import 'dotenv/config';
import dns from 'dns';
import net from 'net';
dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  adminUiPath,
  canPlayerPostAgentMessage,
  getJwtSecret,
  playerOwnsGameLogin,
  requireAdmin,
  requireAuth,
  signToken,
  ticketOwnedByUser,
} from './lib/auth.js';
import { rateLimit } from './middleware/rateLimit.js';
import { Server } from 'socket.io';
import { db, initDatabase, isMongoConnected } from './db/store.js';
import {
  geoPatchForIp,
  resolvePlayerLoginGeo,
  effectivePlayerIp,
  sharedIpCountsForUsers,
  clientIpFromRequest,
  geoBackfillPatchForUser,
} from './lib/playerGeo.js';
import {
  getVapidPublicKey,
  initPushService,
  sendPushToUser,
} from './services/pushService.js';
import { buildSupportReply, cashoutRule } from './services/conciergeService.js';
import { reviewFreeplayInboxScreenshot } from './services/freeplayReviewService.js';
import {
  createGameAccount,
  forceGamePlayerOffline,
  getGameAgentBalance,
  getGamePlayerBalance,
  loadGameCredits,
  redeemGameCredits,
  resetGamePassword,
} from './services/gameApiService.js';
import {
  getTapTapUpStatus,
  initiateTapTapUpPayment,
  resolveTapTapUpProduct,
  isTapTapUpSandbox,
  verifyTapTapUpToken,
  verifyTapTapUpWebhook,
} from './services/taptapupService.js';
import { amountRuleMetaForSlug, normalizeTapTapUpAmount } from './services/taptapupAmountRules.js';
import { createWithdrawalPayout } from './services/paymentGatewayService.js';
import { sendFreeplayTaskEmail, sendOtpEmail, sendSupportReplyEmail } from './services/emailService.js';
import {
  freeplayEligibility,
  freeplayEligibilityError,
} from './lib/freeplayEligibility.js';
import { clientMetaDbPatch, normalizeClientMeta } from './lib/clientMeta.js';

const API_GATEWAY_SLUGS = new Set([
  'taptapup',
  'cashapp',
  'applepay',
  'googlepay',
  'credit',
  'coinbase',
  'wallet',
  'paypal',
  'chime-instant',
  'btc',
]);

const PORT = Number(process.env.PORT || 4000);
const isProd = process.env.NODE_ENV === 'production';

function buildCorsOrigins() {
  const origins = new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://gamestrike.io',
    'http://gamestrike.io',
    'https://www.gamestrike.io',
    'capacitor://localhost',
    'ionic://localhost',
    'http://localhost',
    'https://localhost',
  ]);
  for (const key of ['CLIENT_ORIGIN', 'PUBLIC_APP_URL']) {
    const raw = process.env[key];
    if (!raw) continue;
    try {
      origins.add(new URL(raw).origin);
    } catch {
      // ignore
    }
  }
  return [...origins];
}

const CORS_ORIGINS = buildCorsOrigins();

const app = express();
app.set('trust proxy', true);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: CORS_ORIGINS,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
  },
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || CORS_ORIGINS.includes(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
  })
);

const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 25, keyPrefix: 'auth' });
const agentMessageRateLimit = rateLimit({ windowMs: 60 * 1000, max: 30, keyPrefix: 'agent-msg' });

// One referral bonus for the person who invited this player, after that player's first successful deposit.
async function maybeAwardReferralBonus(playerRecord, depositAmount) {
  if (!playerRecord || playerRecord.referralRewarded || !playerRecord.referredBy) return;
  const paid = Number(depositAmount);
  if (!(paid > 0)) return;

  const settings = await db.getSettings();
  const percent = Math.min(100, Math.max(0, Number(settings.referralBonus || 0)));
  if (!(percent > 0)) return;
  const bonus = Number(((paid * percent) / 100).toFixed(2));
  if (!(bonus > 0)) return;

  const referrer = await db.findUserByPlayerCode(playerRecord.referredBy);
  if (!referrer || String(referrer._id) === String(playerRecord._id)) return;

  const claimed = await db.claimReferralOnce(playerRecord._id);
  if (!claimed) return;

  const paidReferrer = await db.addReferralEarning(referrer._id, bonus);
  const balance = Number(paidReferrer?.walletBalance || 0);

  const refTicketId = `REF-${Math.floor(1000 + Math.random() * 9000)}`;
  const refTicket = await db.createTicket({
    ticketId: refTicketId,
    userId: String(referrer._id),
    playerName: referrer.name,
    type: 'bonus',
    title: `${percent}% referral · $${bonus.toFixed(2)}`,
    subtitle: `${playerRecord.name} deposit $${paid.toFixed(2)} — paid once to the referrer`,
    amount: bonus,
    bonusType: 'Referral Bonus',
    bonusAmount: bonus,
    totalCredit: bonus,
    status: 'Completed',
    walletCredited: true,
  });

  const refMsg = await db.createMessage({
    userId: String(referrer._id),
    threadId: 'concierge',
    sender: 'agent',
    agentName: 'GameStrike Rewards',
    text: `Referral bonus is in. ${playerRecord.name} deposited $${paid.toFixed(2)}, so your ${percent}% ($${bonus.toFixed(2)}) is recorded on your account (referral ledger: $${balance.toFixed(2)}). This pays once per friend.`,
  });

  io.to(`user:${referrer._id}`).emit('ticket:created', refTicket);
  io.to(`user:${referrer._id}`).emit('chat:message', refMsg);
  io.to(`user:${referrer._id}`).emit('wallet:updated', {
    walletBalance: balance,
    referralBonusEarned: Number(paidReferrer?.referralBonusEarned || 0),
    referralCount: Number(paidReferrer?.referralCount || 0),
  });
  io.to('admins').emit('ticket:created', refTicket);

  await sendPushToUser(referrer, {
    title: `Referral bonus $${bonus.toFixed(2)}`,
    body: `${playerRecord.name} deposited. Your ${percent}% referral is in your wallet.`,
    url: '/#/chat',
    tag: refTicketId,
  });
}

async function creditPlayerWallet(userId, amount) {
  const player = await db.findUserById(userId);
  if (!player) return null;
  const next = Number((Number(player.walletBalance || 0) + Number(amount || 0)).toFixed(2));
  await db.updateUser(player._id, { walletBalance: Math.max(0, next) });
  return next;
}

async function resolveGameLoginForLoad(userId, gameName, ticketGameUser = '') {
  const trimmed = String(ticketGameUser || '').trim();
  if (trimmed) return trimmed;
  const userTickets = await db.listTickets(userId);
  const cred = userTickets.find(
    (t) =>
      t.type === 'game-id' &&
      String(t.game || '').toLowerCase() === String(gameName || '').toLowerCase() &&
      t.gameUser &&
      t.status === 'Completed'
  );
  return String(cred?.gameUser || '').trim();
}

/** Deposit + bonus loads straight into the game chosen on the ticket (not site wallet). */
async function fulfillDepositToGame(ticket) {
  if (!ticket || ticket.walletCredited) return ticket;
  const credit = Number(ticket.totalCredit || ticket.amount || 0);
  const gameName = String(ticket.game || '').trim();
  if (credit <= 0 || !gameName) return ticket;

  const gameDoc = await db.findGameByNameOrSlug(gameName);
  if (!gameDoc?.apiConfig?.isConnected) {
    throw new Error(`${gameName} is not connected for automatic load yet.`);
  }

  const gameUser = await resolveGameLoginForLoad(ticket.userId, gameName, ticket.gameUser);
  if (!gameUser) {
    throw new Error(`Game login ID for ${gameName} is missing. Complete Game ID first, then approve the deposit.`);
  }

  await loadGameCredits(gameDoc, gameUser, credit, ticket.ticketId);
  const updated = await db.updateTicketStatus(ticket.ticketId, ticket.status || 'Completed', ticket.adminNote || '', {
    walletCredited: true,
    gameUser,
  });

  const player = await db.findUserById(ticket.userId);
  if (player) {
    const settings = await db.getSettings();
    const mult = Number(settings.withdrawMultiplier || 3);
    const msg = await db.createMessage({
      userId: String(player._id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Cashier',
      text: `**${gameName}** is loaded. **$${credit.toFixed(2)}** (your deposit + bonus) went to game ID \`${gameUser}\` through the live API. Minimum cashout on this game is about **$${Number((credit * mult).toFixed(2))}** (${mult}× your loaded total).`,
      quickReplies: [
        { label: 'Deposit again', action: 'deposit' },
        { label: 'Cashout', action: 'withdraw' },
      ],
    });
    io.to(`user:${player._id}`).emit('chat:message', msg);
  }
  return updated;
}

async function recordDepositCompleted(playerRec, { amount = 0, bonus = 0, total = 0 } = {}) {
  if (!playerRec?._id) return;
  await db.updateUser(playerRec._id, {
    completedDepositsCount: Number(playerRec.completedDepositsCount || 0) + 1,
    depositAmountSinceLastFreeplay:
      Number(playerRec.depositAmountSinceLastFreeplay || 0) + Number(amount || 0),
    lastDepositAmount: Number(amount || 0),
    lastBonusAmount: Number(bonus || 0),
    lastTotalLoad: Number(total || 0),
  });
}

async function touchClientMeta(userId, body = {}) {
  if (!userId) return;
  const meta = normalizeClientMeta(body);
  const patch = clientMetaDbPatch(meta);
  if (Object.keys(patch).length > 1) await db.updateUser(userId, patch);
}

async function fulfillFreeplayToGame(ticket, playerRec, settings) {
  const amount = Number(settings.freeplayAmount || 0);
  const gameName = String(ticket.game || '').trim();
  if (!playerRec || amount <= 0 || !gameName) return null;
  if (!freeplayEligibility(playerRec, settings).eligible) {
    throw new Error(freeplayEligibilityError(playerRec, settings));
  }

  const gameDoc = await db.findGameByNameOrSlug(gameName);
  if (!gameDoc?.apiConfig?.isConnected) {
    throw new Error(`${gameName} is not connected for freeplay load.`);
  }
  const gameUser = await resolveGameLoginForLoad(playerRec._id, gameName, ticket.gameUser);
  if (!gameUser) {
    throw new Error(`Game login ID for ${gameName} is required before freeplay can load.`);
  }

  await loadGameCredits(gameDoc, gameUser, amount, ticket.ticketId);
  await db.updateUser(playerRec._id, {
    freeplayClaimed: true,
    freeplayClaimCount: Number(playerRec.freeplayClaimCount || 0) + 1,
    depositsSinceLastFreeplay: 0,
    depositAmountSinceLastFreeplay: 0,
  });
  await db.updateTicketStatus(ticket.ticketId, 'Completed', ticket.adminNote || 'Freeplay loaded to game', {
    walletCredited: true,
    gameUser,
  });
  return { amount, gameName, gameUser };
}
async function fulfillTapTapUpPayment({ merchantReference, token, status, amount, source = 'webhook' }) {
  const ticketId = merchantReference || '';
  const ticket =
    (ticketId ? await db.findTicketById(ticketId) : null) ||
    (token ? await db.findTicketByExternalRef(token) : null);

  if (!ticket) return null;
  if (ticket.status === 'Completed') {
    if (!ticket.walletCredited) await fulfillDepositToGame(ticket);
    return ticket;
  }

  const paymentStatus = String(status || '').toLowerCase();
  if (paymentStatus === 'completed') {
    const received = Number(amount ?? ticket.amount);
    const totalToLoad = Number(ticket.totalCredit || received);

    const updated = await db.updateTicketStatus(
      ticket.ticketId,
      'Completed',
      `Auto-paid via TapTapUp • Paid $${received.toFixed(2)} + ${ticket.bonusType || 'Bonus'} $${Number(ticket.bonusAmount || 0).toFixed(2)} = Load $${totalToLoad.toFixed(2)} → ${ticket.game} [${source}]`,
      { walletCredited: false }
    );

    const playerRecord = await db.findUserById(updated.userId);
    if (playerRecord) {
      await recordDepositCompleted(playerRecord, {
        amount: received,
        bonus: Number(ticket.bonusAmount || 0),
        total: totalToLoad,
      });
      await maybeAwardReferralBonus(playerRecord, received);
    }

    try {
      await fulfillDepositToGame(updated);
    } catch (loadErr) {
      await db.updateTicketStatus(updated.ticketId, 'Processing', loadErr.message);
      const failMsg = await db.createMessage({
        userId: String(updated.userId),
        threadId: 'concierge',
        sender: 'agent',
        agentName: 'GameStrike Cashier',
        text: `Payment received for ${updated.ticketId}, but game load needs a fix: ${loadErr.message}. Admin will finish the load.`,
      });
      io.to(`user:${updated.userId}`).emit('chat:message', failMsg);
      io.to('admins').emit('ticket:updated', await db.findTicketById(updated.ticketId));
      return await db.findTicketById(updated.ticketId);
    }

    const msg = await db.createMessage({
      userId: String(updated.userId),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Auto-Cashier',
      text: `Payment confirmed. Ticket ${updated.ticketId}: $${totalToLoad.toFixed(2)} (deposit + bonus) is loading to **${updated.game || ticket.game}** on your game ID.`,
    });

    io.to(`user:${updated.userId}`).emit('ticket:updated', updated);
    io.to(`user:${updated.userId}`).emit('chat:message', msg);
    io.to('admins').emit('ticket:updated', updated);

    const player = await db.findUserById(updated.userId);
    if (player) {
      await sendPushToUser(player, {
        title: `Payment Confirmed ($${received.toFixed(2)}) ⚡`,
        body: `Your TapTapUp deposit for ${updated.game || 'GameStrike'} is complete!`,
        url: '/#/chat',
        tag: updated.ticketId,
      });
    }
    return updated;
  }

  if (paymentStatus === 'expired' || paymentStatus === 'failed') {
    const updated = await db.updateTicketStatus(
      ticket.ticketId,
      'Rejected',
      `TapTapUp payment ${paymentStatus}`
    );
    io.to(`user:${updated.userId}`).emit('ticket:updated', updated);
    io.to('admins').emit('ticket:updated', updated);
    return updated;
  }

  return ticket;
}

// =========================================================
// TAPTAPUP SIGNED WEBHOOK (MUST BE BEFORE express.json())
// =========================================================
app.post(
  '/api/webhooks/taptapup',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    try {
      const valid = verifyTapTapUpWebhook(req.body, {
        'x-timestamp': req.get('X-Timestamp'),
        'x-signature': req.get('X-Signature'),
      });
      if (!valid) {
        console.warn('[TapTapUp Webhook] Invalid signature rejected.');
        return res.sendStatus(401);
      }

      const event = JSON.parse(req.body.toString('utf8'));
      const dedupeKey = `${event.merchant_reference || ''}:${event.order_id || ''}:${event.transaction_id || ''}`;
      if (dedupeKey && dedupeKey !== '::' && (await db.hasProcessedEvent(dedupeKey))) {
        return res.sendStatus(200);
      }
      if (dedupeKey && dedupeKey !== '::') await db.markEventProcessed(dedupeKey);

      res.sendStatus(200);

      const eventName = req.get('X-TapTapUp-Event') || event.event || '';
      if (eventName === 'payment.completed' || String(event.status || '').toLowerCase() === 'completed') {
        await fulfillTapTapUpPayment({
          merchantReference: event.merchant_reference,
          token: null,
          status: event.status || 'completed',
          amount: event.amount,
          source: 'taptapup-webhook',
        });
      }
    } catch (err) {
      console.error('[TapTapUp Webhook] Error:', err.message);
      if (!res.headersSent) res.sendStatus(400);
    }
  }
);

app.use(express.json({ limit: '12mb' }));

function settingsForAdminResponse(settings, revealSecrets = false) {
  if (!settings || revealSecrets) return settings;
  const mailboxes = Array.isArray(settings.freeplayMailboxes)
    ? settings.freeplayMailboxes.map((row) => ({
        email: row.email,
        password: row.password ? '••••••••' : '',
      }))
    : [];
  return { ...settings, freeplayMailboxes: mailboxes };
}

const SECRET_MASK = '••••••••';

async function preserveMaskedGameApiSecrets(slug, apiConfig = {}) {
  const next = { ...apiConfig };
  if (next.apiSecret === SECRET_MASK || next.apiKey === SECRET_MASK) {
    const existing = await db.findGameByNameOrSlug(slug);
    const prev = existing?.apiConfig || {};
    if (next.apiSecret === SECRET_MASK) next.apiSecret = prev.apiSecret || '';
    if (next.apiKey === SECRET_MASK) next.apiKey = prev.apiKey || '';
  }
  return next;
}

function gameForAdminResponse(game, revealSecrets = false) {
  if (!game || revealSecrets) return game;
  const apiConfig = game.apiConfig ? { ...game.apiConfig } : undefined;
  if (apiConfig?.apiSecret) apiConfig.apiSecret = '••••••••';
  if (apiConfig?.apiKey) apiConfig.apiKey = '••••••••';
  return apiConfig ? { ...game, apiConfig } : game;
}

function sanitizeAdminPlayer(u, allTickets = [], geoExtras = {}) {
  const uid = String(u._id);
  const mine = (allTickets || []).filter((t) => String(t.userId) === uid);
  const countType = (type, status) =>
    mine.filter((t) => t.type === type && (!status || t.status === status)).length;
  const geo = resolvePlayerLoginGeo(u);
  return {
    ...sanitizeUser(u),
    walletBalance: Number(u.walletBalance || 0),
    deviceId: u.deviceId || '',
    deviceFingerprint: u.deviceFingerprint || '',
    loginCountry: geoExtras.loginCountry || geo.countryCode || '',
    loginCountryName: geoExtras.loginCountryName || geo.countryName || '',
    sharedIpAccountCount: Number(geoExtras.sharedIpAccountCount || 0),
    lastUserAgent: u.lastUserAgent || '',
    lastClientPlatform: u.lastClientPlatform || '',
    lastBrowserLabel: u.lastBrowserLabel || '',
    lastSeenAt: u.lastSeenAt || null,
    isDeviceBlocked: Boolean(u.isDeviceBlocked),
    deviceBlockReason: u.deviceBlockReason || '',
    stats: {
      depositsCompleted: countType('deposit', 'Completed'),
      depositsPending: countType('deposit', 'Processing'),
      withdrawsCompleted: countType('withdraw', 'Completed'),
      withdrawsPending: countType('withdraw', 'Processing'),
      freeplayTickets: countType('freeplay'),
      gameIds: countType('game-id'),
    },
    recentTickets: mine.slice(0, 30).map((t) => ({
      ticketId: t.ticketId,
      type: t.type,
      status: t.status,
      amount: t.amount,
      totalCredit: t.totalCredit,
      game: t.game,
      createdAt: t.createdAt,
    })),
  };
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    _id: String(u._id),
    id: u.playerCode,
    name: u.name,
    username: u.username,
    contact: u.contact,
    role: u.role,
    status: u.status || 'active',
    isDeviceBlocked: Boolean(u.isDeviceBlocked),
    deviceBlockReason: u.deviceBlockReason || '',
    deviceId: u.deviceId || '',
    deviceFingerprint: u.deviceFingerprint || '',
    tier: u.tier,
    completedDepositsCount: Number(u.completedDepositsCount || 0),
    lastDepositAmount: Number(u.lastDepositAmount || 0),
    lastBonusAmount: Number(u.lastBonusAmount || 0),
    lastTotalLoad: Number(u.lastTotalLoad || 0),
    referredBy: u.referredBy || '',
    referralCount: Number(u.referralCount || 0),
    referralBonusEarned: Number(u.referralBonusEarned || 0),
    ...(String(u.role || 'player') === 'admin'
      ? { walletBalance: Number(u.walletBalance || 0) }
      : {}),
    freeplayClaimed: Boolean(u.freeplayClaimed),
    freeplayClaimCount: Number(u.freeplayClaimCount || 0),
    depositsSinceLastFreeplay: Number(u.depositsSinceLastFreeplay || 0),
    depositAmountSinceLastFreeplay: Number(u.depositAmountSinceLastFreeplay || 0),
    joinedAt: u.createdAt
      ? new Date(u.createdAt).toLocaleDateString()
      : new Date().toLocaleDateString(),
  };
}

function mapPlayersForAdmin(rawPlayers, tickets) {
  const ipCounts = sharedIpCountsForUsers(rawPlayers);
  const backfills = [];
  const mapped = (rawPlayers || []).map((p) => {
    const ip = effectivePlayerIp(p);
    const geo = resolvePlayerLoginGeo(p);
    const patch = geoBackfillPatchForUser(p);
    if (patch) {
      backfills.push(db.updateUser(p._id, patch));
    }
    return sanitizeAdminPlayer(p, tickets, {
      loginCountry: geo.countryCode,
      loginCountryName: geo.countryName,
      sharedIpAccountCount: ip ? ipCounts.get(ip) || 1 : 0,
    });
  });
  if (backfills.length) void Promise.all(backfills).catch(() => {});
  return mapped;
}

// =========================================================
// HEALTH & STATUS
// =========================================================
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'gamestrike.io-api',
    database: isMongoConnected() ? 'mongodb' : 'unavailable',
    pushEnabled: Boolean(getVapidPublicKey()),
    taptapupConfigured: Boolean(
      process.env.TAPTAPUP_MERCHANT_ID && process.env.TAPTAPUP_SHARED_SECRET
    ),
    googleOAuth: Boolean(process.env.GOOGLE_CLIENT_ID),
  });
});

// Expose Google Client ID to frontend (safe — public key only)
app.get('/api/auth/google-client-id', (_req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  res.json({ clientId });
});

// =========================================================
// AUTH ROUTES (WITH HOSTINGER SMTP EMAIL OTP)
// =========================================================
app.post('/api/auth/send-otp', authRateLimit, async (req, res) => {
  try {
    const { email, purpose = 'signup' } = req.body;
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const existing = await db.findUserByContact(cleanEmail);
    if (purpose === 'signup' && existing) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }
    if (purpose === 'reset' && !existing) {
      return res.status(404).json({ error: 'No account found with this email address.' });
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    await db.saveOtp(cleanEmail, purpose, otp);
    const result = await sendOtpEmail({ to: cleanEmail, otp, purpose });

    res.json({
      ok: true,
      sentViaSmtp: result.sentViaSmtp,
      devOtp: !isProd && !result.sentViaSmtp ? result.devOtp || undefined : undefined,
      message: result.sentViaSmtp
        ? `OTP sent to ${cleanEmail}. Check your inbox or spam folder.`
        : isProd
          ? 'Email delivery is not configured.'
          : `SMTP not configured yet — test OTP: ${result.devOtp}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/reset-password', authRateLimit, async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ error: 'Email, 6-digit OTP, and new password (6+ chars) are required.' });
    }
    const valid = await db.verifyOtp(email, 'reset', otp);
    if (!valid) {
      return res.status(400).json({ error: 'Invalid or expired OTP code.' });
    }
    const updated = await db.updatePasswordByContact(email, await bcrypt.hash(newPassword, 10));
    if (!updated) return res.status(404).json({ error: 'Account not found.' });
    res.json({ ok: true, message: 'Password updated successfully! You can now sign in.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const user = await db.findUserById(req.auth.id);
  if (!user) return res.status(401).json({ error: 'User not found.' });
  if (user.status === 'suspended' || user.isDeviceBlocked) {
    return res.status(403).json({ error: 'Your account has been suspended.', suspended: true });
  }
  const settings = await db.getSettings();
  res.json({ user: sanitizeUser(user), settings: publicPlatformSettings(settings) });
});

app.get('/api/settings', async (_req, res) => {
  res.json(publicPlatformSettings(await db.getSettings()));
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const {
      welcomeBonusPercent,
      regularBonusPercent,
      referralBonus,
      freeplayMinWithdraw,
      freeplayMaxWithdraw,
      withdrawMultiplier,
      minWithdrawFallback,
      enforceDeviceLimit,
      dailyBonusPercent,
      dailyBonusLabel,
      dailyOfferText,
      freeplayAmount,
      freeplayMinGameBalance,
      freeplayCashoutPercent,
      freeplayDepositsBetweenClaims,
      freeplayDepositAmountRequired,
      freeplayFromEmails,
      freeplayMailboxes,
    } = req.body;
    const current = await db.getSettings();
    const previous = Array.isArray(current.freeplayMailboxes) ? current.freeplayMailboxes : [];
    const incoming = Array.isArray(freeplayMailboxes) ? freeplayMailboxes.slice(0, 5) : [];
    const cleanedMailboxes = incoming
      .map((row) => {
        const email = String(row?.email || '').trim().toLowerCase().slice(0, 120);
        let password = String(row?.password || '');
        const prev = previous.find(
          (item) => String(item?.email || '').trim().toLowerCase() === email
        );
        if (!password || password === SECRET_MASK) {
          password = prev?.password || '';
        }
        return { email, password: password.slice(0, 200) };
      })
      .filter((row) => row.email.includes('@'));
    const saved = await db.updateSettings({
      welcomeBonusPercent: Math.max(0, Number(welcomeBonusPercent ?? 100)),
      regularBonusPercent: Math.max(0, Number(regularBonusPercent ?? 20)),
      referralBonus: Math.min(100, Math.max(0, Number(referralBonus ?? 10))),
      freeplayMinWithdraw: Math.max(1, Number(freeplayMinWithdraw ?? 30)),
      freeplayMaxWithdraw: Math.max(1, Number(freeplayMaxWithdraw ?? 100)),
      withdrawMultiplier: Math.max(1, Number(withdrawMultiplier ?? 3)),
      minWithdrawFallback: Math.max(1, Number(minWithdrawFallback ?? 20)),
      enforceDeviceLimit: enforceDeviceLimit !== false,
      dailyBonusPercent: Math.max(0, Number(dailyBonusPercent ?? 0)),
      dailyBonusLabel: String(dailyBonusLabel || "Today's Bonus").slice(0, 80),
      dailyOfferText: String(dailyOfferText || '').slice(0, 180),
      freeplayAmount: Math.max(0, Number(freeplayAmount ?? 0)),
      freeplayMinGameBalance: Math.max(0, Number(freeplayMinGameBalance ?? 120)),
      freeplayCashoutPercent: Math.min(100, Math.max(0, Number(freeplayCashoutPercent ?? 10))),
      freeplayDepositAmountRequired: Math.max(
        1,
        Number(
          freeplayDepositAmountRequired ??
            freeplayDepositsBetweenClaims ??
            current.freeplayDepositAmountRequired ??
            15
        )
      ),
      freeplayDepositsBetweenClaims: Math.max(
        1,
        Number(
          freeplayDepositAmountRequired ??
            freeplayDepositsBetweenClaims ??
            current.freeplayDepositAmountRequired ??
            15
        )
      ),
      freeplayFromEmails: cleanedMailboxes.map((row) => row.email).join('\n').slice(0, 1000),
      freeplayMailboxes: cleanedMailboxes,
    });
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/register', authRateLimit, async (req, res) => {
  try {
    const { name, contact, password, otp, referredBy = '', deviceId = '', deviceFingerprint = '' } = req.body;
    const clientMeta = normalizeClientMeta(req.body);
    const clientIp = clientIpFromRequest(req);

    const isBlocked = await db.isDeviceBlocked({
      deviceId: deviceId || clientMeta.deviceId,
      deviceFingerprint: deviceFingerprint || clientMeta.deviceFingerprint,
      ip: clientIp,
    });
    if (isBlocked) {
      return res.status(403).json({
        error: 'This device has been permanently blocked from GameStrike.io. Please contact customer support.',
      });
    }

    if (!name || !contact || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }

    const existing = await db.findUserByContact(contact);
    if (existing) {
      return res.status(409).json({ error: 'Account already exists. Please sign in.' });
    }

    if (isProd && !otp) {
      return res.status(400).json({ error: 'Email verification OTP is required.' });
    }
    if (otp) {
      const okOtp = await db.verifyOtp(contact, 'signup', otp);
      if (!okOtp) {
        return res.status(400).json({ error: 'Invalid or expired Email OTP code.' });
      }
    }

    const handle = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'player';
    const signupGeo = geoPatchForIp(clientIp, { registration: true });
    const user = await db.createUser({
      playerCode: `GS-${Math.floor(10000 + Math.random() * 90000)}`,
      name: name.trim(),
      username: `@${handle}${Math.floor(10 + Math.random() * 89)}`,
      contact: contact.toLowerCase().trim(),
      passwordHash: await bcrypt.hash(password, 10),
      role: 'player',
      status: 'active',
      tier: 'Starter',
      deviceId: String(deviceId || clientMeta.deviceId || '').trim(),
      deviceFingerprint: String(deviceFingerprint || clientMeta.deviceFingerprint || '').trim(),
      registrationIp: clientIp,
      ...signupGeo,
      referredBy: String(referredBy || '').trim().toUpperCase(),
    });
    await touchClientMeta(user._id, {
      ...clientMeta,
      deviceId: deviceId || clientMeta.deviceId,
      deviceFingerprint: deviceFingerprint || clientMeta.deviceFingerprint,
    });

    const welcomeMsg = await db.createMessage({
      userId: String(user._id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Concierge',
      text: `Welcome to GameStrike.io, ${user.name}! ⚡\n\nEverything here is automated 24/7 — TapTapUp checkout (Cash App, Card/Apple Pay, Chime, PayPal, BTC), fast cashouts, and Game IDs.\n\nTap any option below or type your message:`,
      quickReplies: [
        { label: '⚡ Auto Deposit (TapTapUp)', action: 'deposit' },
        { label: '💸 Withdraw / Cashout', action: 'withdraw' },
        { label: '🎮 Get Game ID', action: 'game-id' },
        { label: '🏦 Payment Methods', action: 'payments' },
        { label: '🛟 Report Issue / Live Agent', action: 'issue' },
      ],
    });

    io.to('admins').emit('admin:new-player', sanitizeUser(user));

    const platformSettings = await db.getSettings();
    const mailbox = pickFreeplayMailbox(platformSettings, user._id);
    if (mailbox) {
      sendFreeplayTaskEmail({
        to: user.contact,
        name: user.name,
        from: mailbox.email,
        pass: mailbox.password,
        amount: Number(platformSettings.freeplayAmount || 0),
      }).catch((err) => console.warn('[Freeplay email]', err.message));
    }

    res.status(201).json({
      token: signToken(user),
      user: sanitizeUser(user),
      welcomeMessage: welcomeMsg,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  try {
    const { contact, password, deviceId = '', deviceFingerprint = '' } = req.body;
    const clientMeta = normalizeClientMeta(req.body);
    const clientIp = clientIpFromRequest(req);

    // Check device blacklist (Winning Heaven Device Block)
    const isBlocked = await db.isDeviceBlocked({
      deviceId: deviceId || clientMeta.deviceId,
      deviceFingerprint: deviceFingerprint || clientMeta.deviceFingerprint,
      ip: clientIp,
    });
    if (isBlocked) {
      return res.status(403).json({
        error: 'This device has been permanently blocked from GameStrike.io. Please contact customer support.',
      });
    }

    const user = await db.findUserByContact(contact || '');
    if (!user) return res.status(401).json({ error: 'Account not found.' });

    if (user.status === 'suspended' || user.isDeviceBlocked) {
      return res.status(403).json({
        error: 'Your account has been suspended. Please contact customer support.',
      });
    }

    const ok = await bcrypt.compare(password || '', user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Incorrect password.' });

    await db.updateUser(user._id, geoPatchForIp(clientIp));

    await touchClientMeta(user._id, {
      ...clientMeta,
      deviceId: deviceId || clientMeta.deviceId,
      deviceFingerprint: deviceFingerprint || clientMeta.deviceFingerprint,
    });

    const fresh = await db.findUserById(user._id);
    res.json({
      token: signToken(fresh || user),
      user: sanitizeUser(fresh || user),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function isAllowedGoogleRedirect(uri) {
  try {
    const url = new URL(uri);
    if (url.pathname !== '/' && url.pathname !== '') return false;
    const allowed = new Set([
      'https://gamestrike.io',
      'http://localhost:5173',
      'https://localhost',
      'http://localhost',
    ]);
    for (const key of ['PUBLIC_APP_URL', 'CLIENT_ORIGIN']) {
      if (!process.env[key]) continue;
      try {
        allowed.add(new URL(process.env[key]).origin);
      } catch {
        // ignore invalid env URL
      }
    }
    return allowed.has(url.origin);
  } catch {
    return false;
  }
}

const googleSessions = new Map();

function pruneGoogleSessions() {
  const now = Date.now();
  for (const [sid, doc] of googleSessions) {
    if (doc.expiresAt < now) googleSessions.delete(sid);
  }
}

app.post('/api/auth/google/session', (_req, res) => {
  pruneGoogleSessions();
  const sid = crypto.randomBytes(24).toString('hex');
  googleSessions.set(sid, { status: 'pending', expiresAt: Date.now() + 10 * 60 * 1000 });
  res.json({ sid });
});

app.get('/api/auth/google/session/:sid', (req, res) => {
  const doc = googleSessions.get(req.params.sid);
  if (!doc || doc.expiresAt < Date.now()) {
    return res.status(404).json({ error: 'Login session expired.' });
  }
  if (doc.status !== 'ready') return res.json({ status: 'pending' });
  googleSessions.delete(req.params.sid);
  res.json({
    status: 'ready',
    token: doc.token,
    user: doc.user,
    isNewUser: Boolean(doc.isNewUser),
  });
});

function rememberGoogleSession(sid, payload) {
  if (!sid) return;
  const doc = googleSessions.get(sid);
  if (!doc || doc.expiresAt < Date.now()) return;
  googleSessions.set(sid, { ...doc, status: 'ready', ...payload });
}

// GOOGLE OAUTH — Continue with Google
app.post('/api/auth/google', async (req, res) => {
  try {
    let { idToken, credential, accessToken } = req.body;

    if (req.body.code) {
      const redirectUri = String(req.body.redirectUri || '');
      if (!isAllowedGoogleRedirect(redirectUri)) {
        return res.status(400).json({ error: 'Google redirect is not allowed for this app.' });
      }
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      if (!clientId || !clientSecret) {
        return res.status(500).json({ error: 'Google sign-in is not configured on the server.' });
      }
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: String(req.body.code),
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        return res.status(401).json({
          error: tokenData.error_description || 'Google sign-in could not be verified. Please try again.',
        });
      }
      accessToken = tokenData.access_token;
    }

    let googleEmail = '';
    let googleName = '';
    let googlePicture = '';

    if (accessToken) {
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const info = await infoRes.json().catch(() => ({}));
      if (!infoRes.ok || !info.email) {
        return res.status(401).json({ error: 'Google sign-in could not be verified. Please try again.' });
      }
      if (info.email_verified === false) {
        return res.status(401).json({ error: 'That Google account email is not verified.' });
      }
      googleEmail = String(info.email).toLowerCase().trim();
      googleName = info.name || info.given_name || googleEmail.split('@')[0];
      googlePicture = info.picture || '';
    } else {
      const tokenToVerify = idToken || credential;
      if (!tokenToVerify) {
        return res.status(400).json({ error: 'Google sign-in token is required.' });
      }

      const parts = String(tokenToVerify).split('.');
      if (parts.length !== 3) {
        return res.status(400).json({ error: 'Invalid Google token format.' });
      }
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));

      googleEmail = (payload.email || '').toLowerCase().trim();
      googleName = payload.name || payload.given_name || googleEmail.split('@')[0];
      googlePicture = payload.picture || '';

      if (!googleEmail) {
        return res.status(400).json({ error: 'Google token does not contain an email.' });
      }

      const clientId = process.env.GOOGLE_CLIENT_ID;
      if (clientId && payload.aud !== clientId) {
        return res.status(401).json({ error: 'Google token audience mismatch.' });
      }
    }

    // Check if user already exists
    let user = await db.findUserByContact(googleEmail);

    if (user) {
      if (user.status === 'suspended' || user.isDeviceBlocked) {
        return res.status(403).json({
          error: 'Your account has been suspended. Please contact customer support.',
        });
      }
      // Existing user — login
      const existingPayload = {
        token: signToken(user),
        user: sanitizeUser(user),
        isNewUser: false,
      };
      rememberGoogleSession(String(req.body.sid || ''), existingPayload);
      res.json(existingPayload);
    } else {
      // New user — auto-register via Google
      const handle = googleName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'player';
      const randomPass = `google_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

      user = await db.createUser({
        playerCode: `GS-${Math.floor(10000 + Math.random() * 90000)}`,
        name: googleName,
        username: `@${handle}${Math.floor(10 + Math.random() * 89)}`,
        contact: googleEmail,
        passwordHash: await bcrypt.hash(randomPass, 10),
        role: 'player',
        status: 'active',
        tier: 'Starter',
        googlePicture,
      });

      await db.createMessage({
        userId: String(user._id),
        threadId: 'concierge',
        sender: 'agent',
        agentName: 'GameStrike Concierge',
        text: `Welcome to GameStrike.io, ${user.name}! ⚡\n\nYou signed in with Google — your account is live! Request Instant Deposits, Cashouts, or Game IDs right here.`,
        quickReplies: [
          { label: '⚡ Auto Deposit (TapTapUp)', action: 'deposit' },
          { label: '💸 Withdraw / Cashout', action: 'withdraw' },
          { label: '🎮 Get Game ID', action: 'game-id' },
          { label: '🏦 Payment Methods', action: 'payments' },
        ],
      });

      io.to('admins').emit('admin:new-player', sanitizeUser(user));

      const platformSettings = await db.getSettings();
      const mailbox = pickFreeplayMailbox(platformSettings, user._id);
      if (mailbox) {
        sendFreeplayTaskEmail({
          to: user.contact,
          name: user.name,
          from: mailbox.email,
          pass: mailbox.password,
          amount: Number(platformSettings.freeplayAmount || 0),
        }).catch((err) => console.warn('[Freeplay email]', err.message));
      }

      const createdPayload = {
        token: signToken(user),
        user: sanitizeUser(user),
        isNewUser: true,
      };
      rememberGoogleSession(String(req.body.sid || ''), createdPayload);
      res.status(201).json(createdPayload);
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// PUSH NOTIFICATIONS
// =========================================================
app.get('/api/push/vapid-public-key', (_req, res) => {
  res.json({ publicKey: getVapidPublicKey() });
});

app.post('/api/push/subscribe', requireAuth, async (req, res) => {
  try {
    const { subscription, fcmToken } = req.body;
    await db.addPushSubscription(req.auth.id, subscription, fcmToken);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/push/unsubscribe', requireAuth, async (req, res) => {
  try {
    const { subscription, fcmToken, clearAll } = req.body || {};
    if (clearAll) {
      await db.clearPushForUser(req.auth.id);
    } else {
      await db.removePushEndpoints(req.auth.id, {
        fcmToken,
        endpoint: subscription?.endpoint,
      });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/push/send', requireAdmin, async (req, res) => {
  try {
    const { userId, title, body, url, broadcastAll } = req.body;
    if (!broadcastAll && !userId) {
      return res.status(400).json({
        error: 'Select a player, or turn on “Send to all players” for a marketing broadcast.',
      });
    }
    const targets = broadcastAll
      ? await db.listPlayers()
      : [await db.findUserById(userId)].filter(Boolean);
    if (!targets.length) {
      return res.status(404).json({ error: 'Player not found.' });
    }

    let totalWeb = 0;
    let totalFcm = 0;
    for (const target of targets) {
      const result = await sendPushToUser(target, { title, body, url });
      totalWeb += result.webPushSent;
      totalFcm += result.fcmSent;
      io.to(`user:${target._id}`).emit('notification:push', { title, body, url });
    }

    res.json({ ok: true, recipients: targets.length, totalWeb, totalFcm });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// PUBLIC DYNAMIC CATALOG (ONLY REAL CONNECTED GAMES + CASHTAP)
// =========================================================
function publicGameRows(games) {
  return (games || [])
    .filter((g) => g.enabled !== false)
    .map(({ apiConfig, ...rest }) => ({
      ...rest,
      imageUrl: normalizeGameImageUrl(rest.imageUrl),
      id: rest.slug || rest.id,
      slug: rest.slug,
      apiConnected: Boolean(apiConfig?.isConnected),
    }));
}

app.get('/api/games', async (_req, res) => {
  const games = await db.listGames();
  res.json(publicGameRows(games));
});

const PUBLIC_METHOD_NAMES = {
  taptapup: 'All Methods',
  cashtap: 'All Methods',
  cashapp: 'Cash App',
  applepay: 'Apple Pay',
  googlepay: 'Google Pay',
  credit: 'Credit / Debit Card',
  coinbase: 'Card, Bank or Apple Pay',
  paypal: 'PayPal',
  'chime-instant': 'Chime (Instant)',
  wallet: 'Bitcoin (BTC)',
  chime: 'Chime (Manual)',
};

function publicPlatformSettings(settings) {
  if (!settings || typeof settings !== 'object') return settings;
  const { freeplayMailboxes, freeplayFromEmails, ...rest } = settings;
  return rest;
}

function pickFreeplayMailbox(settings, userId) {
  const rows = Array.isArray(settings?.freeplayMailboxes) ? settings.freeplayMailboxes : [];
  const ready = rows
    .map((row) => ({
      email: String(row?.email || '').trim(),
      password: String(row?.password || ''),
    }))
    .filter((row) => row.email.includes('@') && row.password);
  if (!ready.length) return null;
  const seed = Math.abs([...String(userId || '')].reduce((sum, ch) => sum + ch.charCodeAt(0), 0));
  return ready[seed % ready.length];
}

function publicMethodName(gateway) {
  const known = PUBLIC_METHOD_NAMES[String(gateway.slug || '').toLowerCase()];
  if (known) return known;
  const cleaned = String(gateway.name || '')
    .replace(/\s*[([{][^)\]}]*(?:cash\s*tap|taptapup|api|manual\s*verify)[^)\]}]*[)\]}]/gi, '')
    .replace(/\b(via\s+)?(cash\s*tap|taptapup)(\s+checkout|\s+api)?\b/gi, '')
    .replace(/\b(g\s*)?api\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,–—-]+|[\s,–—-]+$/g, '')
    .trim();
  return cleaned || gateway.name;
}

app.get('/api/gateways', async (_req, res) => {
  const gateways = await db.listGateways();
  const hidePaypalSandbox = isTapTapUpSandbox() && process.env.TAPTAPUP_HIDE_PAYPAL !== 'false';
  res.json(
    gateways
      .filter((g) => g.enabled !== false)
      .filter((g) => !(hidePaypalSandbox && String(g.slug || '').toLowerCase() === 'paypal'))
      .map(({ apiConfig, badge, ...rest }) => {
        const slug = String(rest.slug || '').toLowerCase();
        const id = slug === 'cashtap' ? 'taptapup' : rest.slug;
        const isTap =
          String(apiConfig?.provider || '').toLowerCase() === 'taptapup' ||
          ['cashapp', 'applepay', 'googlepay', 'credit', 'paypal', 'chime-instant', 'wallet'].includes(
            slug
          );
        const amtMeta = isTap ? amountRuleMetaForSlug(id) : null;
        return {
          ...rest,
          slug: id,
          id,
          name: publicMethodName({ ...rest, slug: id }),
          handle: String(rest.handle || '').replace(/\bcash\s*tap\b/gi, 'TapTapUp'),
          badge: '',
          ...(amtMeta
            ? {
                minAmount: amtMeta.min,
                maxAmount: amtMeta.max,
                tapTapUpQuickAmounts: amtMeta.quickPick,
                tapTapUpAmountNote: amtMeta.chargeNote,
              }
            : {}),
        };
      })
  );
});

// =========================================================
// PLAYER CHAT & AUTO CASHTAP TICKETS
// =========================================================
async function replyAsSupport(user, saved) {
  if (!user) return;
  io.to(`user:${user._id}`).emit('chat:typing', { sender: 'agent', isTyping: true });
  try {
    const [settings, games, gateways, tickets, history, referralsJoined] = await Promise.all([
      db.getSettings(),
      db.listGames(),
      db.listGateways(),
      db.listTickets(user._id),
      db.listMessagesByUser(user._id),
      db.countUsersReferredBy(user.playerCode),
    ]);
    const reply = await buildSupportReply({
      user: { ...user, referralsJoined },
      message: saved,
      settings,
      games,
      gateways,
      tickets,
      history,
    });
    const agentMsg = await db.createMessage({
      userId: String(user._id),
      threadId: saved.threadId || 'concierge',
      sender: 'agent',
      agentName: reply.agentName,
      text: reply.text,
      card: reply.card,
      cardData: reply.cardData,
      quickReplies: reply.quickReplies,
      read: true,
    });
    io.to(`user:${user._id}`).emit('chat:message', agentMsg);
    io.to('admins').emit('chat:message', agentMsg);
    sendPushToUser(user, {
      title: 'GameStrike Support',
      body: reply.text,
      url: '/#/chat',
      tag: `support-${user._id}`,
    }).catch(() => {});
  } finally {
    io.to(`user:${user._id}`).emit('chat:typing', { sender: 'agent', isTyping: false });
  }
}

app.post('/api/device/check', async (req, res) => {
  try {
    const meta = normalizeClientMeta(req.body);
    const clientIp = clientIpFromRequest(req);
    const block = await db.findDeviceBlock({
      deviceId: meta.deviceId,
      deviceFingerprint: meta.deviceFingerprint,
      ip: clientIp,
    });
    if (block) {
      return res.json({
        blocked: true,
        reason: block.reason || 'This device cannot use GameStrike.',
      });
    }
    res.json({ blocked: false });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/chat/history', requireAuth, async (req, res) => {
  const [messages, tickets, games] = await Promise.all([
    db.listMessagesByUser(req.auth.id),
    db.listTickets(req.auth.id),
    db.listGames(),
  ]);
  res.json({ messages, tickets, games: publicGameRows(games) });
});

app.post('/api/chat/message', requireAuth, async (req, res) => {
  try {
    const { threadId = 'concierge', text = '', attachmentUrl, attachmentName, clientMeta } = req.body;
    const user = await db.findUserById(req.auth.id);
    if (user?.status === 'suspended' || user?.isDeviceBlocked) {
      return res.status(403).json({ error: 'Your account is suspended.' });
    }
    await touchClientMeta(req.auth.id, clientMeta || req.body);
    const saved = await db.createMessage({
      userId: String(req.auth.id),
      threadId,
      sender: 'user',
      text,
      attachmentUrl,
      attachmentName,
      read: false,
    });

    io.to(`user:${req.auth.id}`).emit('chat:message', saved);
    io.to('admins').emit('chat:message', { ...saved, playerName: user?.name || 'Player' });

    const admins = await db.listAdmins();
    for (const admin of admins) {
      sendPushToUser(admin, {
        title: `New message from ${user?.name || 'Player'}`,
        body: text || 'Sent an attachment',
        url: adminUiPath(),
        tag: `player-msg-${req.auth.id}`,
      });
    }

    res.status(201).json(saved);

    if (text || attachmentUrl) {
      replyAsSupport(user, saved).catch((err) => console.warn('[Concierge]', err.message));
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Persist automated concierge replies & interactive cards to DB so refresh NEVER loses them
app.post('/api/chat/agent-message', agentMessageRateLimit, requireAuth, async (req, res) => {
  try {
    if (req.auth.role !== 'admin' && !canPlayerPostAgentMessage(req.body)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const {
      threadId = 'concierge',
      agentName = 'GameStrike Concierge',
      text = '',
      card,
      cardData,
      quickReplies,
    } = req.body;

    const saved = await db.createMessage({
      userId: String(req.auth.id),
      threadId,
      sender: 'agent',
      agentName,
      text,
      card,
      cardData,
      quickReplies,
      read: true,
    });

    io.to(`user:${req.auth.id}`).emit('chat:message', saved);
    io.to('admins').emit('chat:message', saved);

    res.status(201).json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Edit a chat message (Player edits own message; Admin edits agent replies)
app.patch('/api/chat/message/:messageId', requireAuth, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: 'Message text cannot be empty.' });
    }
    const msg = await db.findMessageById(req.params.messageId);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (msg.deletedForEveryone) {
      return res.status(400).json({ error: 'Cannot edit a deleted message.' });
    }

    const isAdmin = req.auth.role === 'admin';
    const isOwnerPlayer = String(msg.userId) === String(req.auth.id) && msg.sender === 'user';
    const isAdminEditingAgent = isAdmin && msg.sender === 'agent';

    if (!isOwnerPlayer && !isAdminEditingAgent) {
      return res.status(403).json({ error: 'You can only edit your own messages.' });
    }

    const updated = await db.updateMessage(req.params.messageId, {
      text: String(text).trim(),
      edited: true,
    });

    io.to(`user:${msg.userId}`).emit('chat:message-updated', updated);
    io.to('admins').emit('chat:message-updated', updated);

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete for Everyone (Player deletes own message; Admin can delete any message)
app.delete('/api/chat/message/:messageId', requireAuth, async (req, res) => {
  try {
    const msg = await db.findMessageById(req.params.messageId);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const isAdmin = req.auth.role === 'admin';
    const isOwnerPlayer = String(msg.userId) === String(req.auth.id) && msg.sender === 'user';

    if (!isAdmin && !isOwnerPlayer) {
      return res.status(403).json({ error: 'You can only delete your own messages.' });
    }

    const updated = await db.updateMessage(req.params.messageId, {
      text: '',
      attachmentUrl: null,
      attachmentName: null,
      card: null,
      cardData: null,
      quickReplies: [],
      deletedForEveryone: true,
    });

    io.to(`user:${msg.userId}`).emit('chat:message-updated', updated);
    io.to('admins').emit('chat:message-updated', updated);

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// EMOJI REACTION (Winning Heaven Message React)
app.post('/api/chat/message/:messageId/react', requireAuth, async (req, res) => {
  try {
    const { emoji } = req.body;
    if (!emoji) return res.status(400).json({ error: 'Emoji is required.' });

    const msg = await db.findMessageById(req.params.messageId);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    const isAdmin = req.auth.role === 'admin';
    if (!isAdmin && String(msg.userId) !== String(req.auth.id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const user = await db.findUserById(req.auth.id);
    const updated = await db.toggleMessageReaction(
      req.params.messageId,
      emoji,
      user?.contact || req.auth.id
    );
    if (!updated) return res.status(404).json({ error: 'Message not found.' });

    io.to(`user:${updated.userId}`).emit('chat:message-updated', updated);
    io.to('admins').emit('chat:message-updated', updated);

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DEPOSIT (SUPPORTS BOTH CASHTAP AUTO API AND MANUAL GATEWAYS LIKE CHIME WITH RECEIPT SCREENSHOT)
app.post('/api/tickets/deposit', requireAuth, async (req, res) => {
  let welcomeLocked = false;
  try {
    const {
      game = 'GameStrike Wallet',
      amount,
      method = 'taptapup',
      receiptScreenshotUrl = '',
      senderTag = '',
    } = req.body;
    const gatewayMethod = String(method || 'taptapup').toLowerCase() === 'cashtap' ? 'taptapup' : method;
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount < 0.5) {
      return res.status(400).json({ error: 'Invalid deposit amount.' });
    }

    const user = await db.findUserById(req.auth.id);
    const settings = await db.getSettings();
    const gw = await db.findGatewayByNameOrSlug(gatewayMethod);
    if (gw && gw.enabled === false) {
      return res.status(400).json({ error: `${gw.name} is hidden. Pick another payment method.` });
    }
    const ticketId = `DEP-${Math.floor(1000 + Math.random() * 9000)}`;

    const userTickets = await db.listTickets(req.auth.id);
    const welcomeAlreadyOpen = userTickets.some(
      (t) =>
        t.type === 'deposit' &&
        t.bonusType === 'Welcome Bonus' &&
        !['Rejected', 'Cancelled'].includes(String(t.status || ''))
    );
    const claimedWelcome = welcomeAlreadyOpen
      ? false
      : Boolean(await db.claimWelcomeOnce(user._id));
    welcomeLocked = claimedWelcome;
    const isFirstDeposit = claimedWelcome;
    const bonusType = isFirstDeposit ? 'Welcome Bonus' : 'Regular Bonus';
    const bonusPercent = isFirstDeposit
      ? Number(settings.welcomeBonusPercent || 0)
      : Number(settings.regularBonusPercent || 0);
    const bonusAmount = Number(((numericAmount * bonusPercent) / 100).toFixed(2));
    const dailyPercent = req.body.applyDailyBonus ? Number(settings.dailyBonusPercent || 0) : 0;
    const dailyBonusAmount = Number(((numericAmount * dailyPercent) / 100).toFixed(2));
    const totalCredit = Number((numericAmount + bonusAmount + dailyBonusAmount).toFixed(2));

    // Automatically attach player's saved Game Login ID for this game so Admin knows exact account!
    const gameCred = userTickets.find(
      (t) =>
        t.type === 'game-id' &&
        String(t.game || '').toLowerCase() === String(game || '').toLowerCase() &&
        t.gameUser
    );
    const resolvedGameUser = gameCred?.gameUser || '';
    if (!resolvedGameUser) {
      if (welcomeLocked) await db.releaseWelcomeBonus(user._id);
      return res.status(400).json({
        error: `Get your **${game}** Game ID first (chat → Game ID), then deposit so we can load credits to the right account.`,
      });
    }

    const isTapTapUpAuto = String(gw?.apiConfig?.provider || '').toLowerCase() === 'taptapup';
    const isManual =
      !isTapTapUpAuto &&
      (gw?.apiConfig?.provider === 'manual' ||
        (gw && !gw.apiConfig?.isConnected && !API_GATEWAY_SLUGS.has(String(gw.slug || '').toLowerCase())));

    if (isTapTapUpAuto) {
      const amountCheck = normalizeTapTapUpAmount(gw?.slug || gatewayMethod, numericAmount);
      if (!amountCheck.ok) {
        if (welcomeLocked) await db.releaseWelcomeBonus(user._id);
        return res.status(400).json({ error: amountCheck.message });
      }
    }

    if (isManual) {
      if (!receiptScreenshotUrl) {
        if (welcomeLocked) await db.releaseWelcomeBonus(user._id);
        return res.status(400).json({
          error: `Please upload your ${gw?.name || method} payment receipt screenshot before submitting.`,
        });
      }
      const playerTag = String(senderTag || '').trim();
      if (!playerTag) {
        if (welcomeLocked) await db.releaseWelcomeBonus(user._id);
        return res.status(400).json({
          error: 'Enter the payment tag you sent the money from.',
        });
      }

      const ticket = await db.createTicket({
        ticketId,
        userId: String(req.auth.id),
        playerName: user?.name || 'Player',
        type: 'deposit',
        title: `Manual Deposit $${numericAmount.toFixed(2)} → ${game}`,
        subtitle: `${gw?.name || method} • Player tag: ${playerTag} • +${bonusPercent}% ${bonusType} ($${bonusAmount.toFixed(2)}) = Credit $${totalCredit.toFixed(2)}`,
        amount: numericAmount,
        bonusType,
        bonusPercent,
        bonusAmount,
        dailyBonusAmount,
        totalCredit,
        game,
        gameUser: resolvedGameUser,
        method: gw?.name || method,
        handle: gw?.handle || '',
        senderTag: playerTag,
        isManualGateway: true,
        receiptScreenshotUrl,
        status: 'Processing',
        externalRef: ticketId,
      });

      const agentMsg = await db.createMessage({
        userId: String(req.auth.id),
        threadId: 'concierge',
        sender: 'agent',
        agentName: 'GameStrike Cashier Desk',
        text: `Manual Deposit Ticket ${ticketId} received! 🧾\nDeposit: $${numericAmount.toFixed(2)} + **${bonusType} (${bonusPercent}% = $${bonusAmount.toFixed(2)})** = **$${totalCredit.toFixed(2)}** for ${game}.\nYour payment tag: \`${playerTag}\`.\n\nOur Admin is verifying your payment screenshot now.`,
        attachmentUrl: receiptScreenshotUrl,
        attachmentName: `${gw?.name || method} Payment Receipt`,
        card: 'ticket-receipt',
        cardData: {
          ticketId,
          ticketType: 'deposit',
          game,
          amount: totalCredit,
          method: `${gw?.name || method} (Verifying Receipt)`,
          handle: resolvedGameUser || gw?.handle || 'Pending Admin Verify',
        },
      });

      io.to(`user:${req.auth.id}`).emit('ticket:created', ticket);
      io.to(`user:${req.auth.id}`).emit('chat:message', agentMsg);
      io.to('admins').emit('ticket:created', ticket);

      const admins = await db.listAdmins();
      for (const admin of admins) {
        sendPushToUser(admin, {
          title: `🧾 Manual Deposit ($${numericAmount} → Load $${totalCredit})`,
          body: `${user?.name} sent ${gw?.name || method} receipt for ${game} (${resolvedGameUser || 'No ID yet'})`,
          url: adminUiPath(),
          tag: ticketId,
        });
      }

      return res.status(201).json({ ticket, message: agentMsg, isManual: true });
    }

    const appBase = (process.env.PUBLIC_APP_URL || process.env.CLIENT_ORIGIN || 'https://gamestrike.io').replace(/\/$/, '');
    const returnUrl = `${appBase}/#/chat?deposit=success&ticket=${ticketId}`;
    const webhookUrl = `${appBase}/api/webhooks/taptapup`;
    const gatewaySlug = gw?.slug || gatewayMethod;
    const { productId, paymentProvider } = resolveTapTapUpProduct(gatewaySlug, gw);
    console.log(
      `[TapTapUp] deposit ${ticketId} method=${gatewayMethod} slug=${gatewaySlug} product=${productId}` +
        (paymentProvider ? ` provider=${paymentProvider}` : '')
    );
    const customerEmail = String(user?.contact || '').includes('@')
      ? user.contact
      : `player+${String(req.auth.id).slice(-8)}@gamestrike.io`;

    const session = await initiateTapTapUpPayment({
      productId,
      amount: numericAmount,
      email: customerEmail,
      merchantReference: ticketId,
      returnUrl,
      webhookUrl,
      paymentProvider,
    });

    const ticket = await db.createTicket({
      ticketId,
      userId: String(req.auth.id),
      playerName: user?.name || 'Player',
      type: 'deposit',
      title: `TapTapUp Deposit $${numericAmount.toFixed(2)} → ${game}`,
      subtitle: `Paid $${numericAmount.toFixed(2)} + ${bonusPercent}% ${bonusType} ($${bonusAmount.toFixed(2)}) = Total Load $${totalCredit.toFixed(2)}${resolvedGameUser ? ` • ID: ${resolvedGameUser}` : ''}`,
      amount: numericAmount,
      bonusType,
      bonusPercent,
      bonusAmount,
      dailyBonusAmount,
      totalCredit,
      game,
      gameUser: resolvedGameUser,
      method: gw?.name ? `TapTapUp (${gw.name})` : 'TapTapUp Checkout',
      handle: session.redirectUrl || session.url,
      isManualGateway: false,
      status: 'Processing',
      externalRef: session.token || session.id,
    });

    const agentMsg = await db.createMessage({
      userId: String(req.auth.id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Auto-Cashier',
      text:
        `TapTapUp checkout is ready for Ticket ${ticketId}!\nPay **$${numericAmount.toFixed(2)}** via ${ticket.method} + **${bonusType} (${bonusPercent}% = $${bonusAmount.toFixed(2)})** game credit = **$${totalCredit.toFixed(2)} total load** on ${game}${resolvedGameUser ? ` (${resolvedGameUser})` : ''}.` +
        (isTapTapUpSandbox() && ['applepay', 'googlepay', 'credit'].includes(String(gatewaySlug || '').toLowerCase())
          ? '\n\n_Note: TapTapUp **sandbox** may show a Cash App QR (FuturePay) even for Apple/Google Pay — that is their test rail. Live credentials usually open the correct wallet._'
          : ''),
      card: 'ticket-receipt',
      cardData: {
        ticketId,
        ticketType: 'deposit',
        game,
        amount: numericAmount,
        totalCredit,
        method: ticket.method,
        checkoutUrl: session.redirectUrl || session.url,
        sessionId: session.token || session.id,
        taptapupProductId: productId,
        taptapupPaymentProvider: paymentProvider || '',
      },
    });

    io.to(`user:${req.auth.id}`).emit('ticket:created', ticket);
    io.to(`user:${req.auth.id}`).emit('chat:message', agentMsg);
    io.to('admins').emit('ticket:created', ticket);

    res.status(201).json({ ticket, message: agentMsg, session });
    welcomeLocked = false;
  } catch (err) {
    if (welcomeLocked) await db.releaseWelcomeBonus(req.auth.id);
    res.status(err.status || 400).json({ error: err.message, code: err.code });
  }
});

// TapTapUp token sync (fallback when webhooks are unreachable)
app.get('/api/tickets/:ticketId/sync', requireAuth, async (req, res) => {
  try {
    const ticket = await db.findTicketById(req.params.ticketId);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    if (!ticketOwnedByUser(ticket, req.auth.id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (!ticket.externalRef || ticket.isManualGateway) {
      return res.json({ ticket, session: null });
    }

    let session = null;
    try {
      session = await verifyTapTapUpToken(ticket.externalRef);
    } catch {
      session = await getTapTapUpStatus(ticket.externalRef);
    }
    const updated = await fulfillTapTapUpPayment({
      merchantReference: ticket.ticketId,
      token: ticket.externalRef,
      status: session?.status,
      amount: Number(session?.amount || ticket.amount),
      source: 'live-sync',
    });
    res.json({ ticket: updated || ticket, session });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/wallet/load', requireAuth, (req, res) => {
  res.status(410).json({
    error: 'Site wallet load is off. Deposits load straight into the game you pick when you deposit.',
  });
});

app.post('/api/tickets/freeplay', requireAuth, async (req, res) => {
  try {
    const user = await db.findUserById(req.auth.id);
    const settings = await db.getSettings();
    const userTickets = await db.listTickets(req.auth.id);
    const elig = freeplayEligibility(user, settings, userTickets);
    if (!elig.eligible) {
      return res.status(400).json({ error: freeplayEligibilityError(user, settings, userTickets) });
    }
    const screenshot = String(req.body.receiptScreenshotUrl || '');
    const game = String(req.body.game || '').trim();
    if (!screenshot) {
      return res.status(400).json({ error: 'Upload the Primary inbox screenshot first.' });
    }
    if (!game) {
      return res.status(400).json({ error: 'Pick which connected game freeplay should load on.' });
    }

    const gameUser = await resolveGameLoginForLoad(req.auth.id, game, req.body.gameUser);
    if (!gameUser) {
      return res.status(400).json({
        error: `Get your **${game}** Game ID in chat first, then send the freeplay screenshot.`,
      });
    }

    const amount = Number(settings.freeplayAmount || 0);
    const ticket = await db.createTicket({
      ticketId: `FP-${Math.floor(1000 + Math.random() * 9000)}`,
      userId: String(req.auth.id),
      playerName: user?.name || 'Player',
      type: 'freeplay',
      title: `Freeplay inbox check $${amount.toFixed(2)} → ${game}`,
      subtitle: `Primary inbox screenshot • load to ${gameUser}`,
      amount,
      totalCredit: amount,
      game,
      gameUser,
      receiptScreenshotUrl: screenshot,
      status: 'Processing',
    });

    const review = await reviewFreeplayInboxScreenshot(screenshot);
    let playerMsg;

    if (review.decision === 'approve') {
      try {
        await fulfillFreeplayToGame(ticket, user, settings);
        const done = await db.findTicketById(ticket.ticketId);
        playerMsg = await db.createMessage({
          userId: String(user._id),
          threadId: 'concierge',
          sender: 'agent',
          agentName: 'GameStrike Support',
          text: `Your inbox screenshot passed review (${ticket.ticketId}). Freeplay **$${amount.toFixed(2)}** is loaded on **${game}** (ID \`${gameUser}\`).`,
        });
        io.to(`user:${user._id}`).emit('ticket:updated', done || ticket);
        io.to('admins').emit('ticket:updated', done || ticket);
      } catch (loadErr) {
        playerMsg = await db.createMessage({
          userId: String(user._id),
          threadId: 'concierge',
          sender: 'agent',
          agentName: 'GameStrike Support',
          text: `Screenshot looked fine (${ticket.ticketId}) but auto-load failed: ${loadErr.message}. Admin will finish it.`,
        });
        io.to('admins').emit('ticket:created', ticket);
      }
    } else if (review.decision === 'reject') {
      const note = review.playerMessage || 'Screenshot does not match the Primary inbox list rule.';
      await db.updateTicketStatus(ticket.ticketId, 'Rejected', note);
      playerMsg = await db.createMessage({
        userId: String(user._id),
        threadId: 'concierge',
        sender: 'agent',
        agentName: 'GameStrike Support',
        text: `Freeplay screenshot (${ticket.ticketId}) was not accepted.\n\n${note}`,
        card: elig.eligible ? 'freeplay-task' : undefined,
      });
      io.to('admins').emit('ticket:updated', await db.findTicketById(ticket.ticketId));
    } else {
      playerMsg = await db.createMessage({
        userId: String(user._id),
        threadId: 'concierge',
        sender: 'agent',
        agentName: 'GameStrike Support',
        text: `Got your freeplay screenshot (${ticket.ticketId}). We are double-checking it; if it passes, **$${amount.toFixed(2)}** loads on **${game}**.`,
      });
      io.to('admins').emit('ticket:created', ticket);
      await sendPushToUser(user, {
        title: 'Freeplay waiting on review',
        body: ticket.ticketId,
        url: '/#/chat',
        tag: ticket.ticketId,
      });
    }

    const freshUser = await db.findUserById(user._id);
    if (freshUser) {
      io.to(`user:${user._id}`).emit('profile:updated', sanitizeUser(freshUser));
    }
    io.to(`user:${user._id}`).emit('chat:message', playerMsg);
    res.status(201).json({
      ticket: (await db.findTicketById(ticket.ticketId)) || ticket,
      review: review.decision,
      user: freshUser ? sanitizeUser(freshUser) : undefined,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/players/:id/wallet', requireAdmin, async (req, res) => {
  try {
    const balance = Number(req.body.walletBalance);
    if (!Number.isFinite(balance) || balance < 0) {
      return res.status(400).json({ error: 'Enter a wallet balance of 0 or more.' });
    }
    const updated = await db.updateUser(req.params.id, { walletBalance: Number(balance.toFixed(2)) });
    if (!updated) return res.status(404).json({ error: 'Player not found' });
    res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tickets/withdraw', requireAuth, async (req, res) => {
  try {
    const {
      game = 'GameStrike Wallet',
      gameUser,
      amount,
      method,
      payoutTag,
      balanceScreenshotUrl = '',
      qrScreenshotUrl = '',
    } = req.body;

    const user = await db.findUserById(req.auth.id);
    const settings = await db.getSettings();
    const gw = await db.findGatewayByNameOrSlug(method);
    if (gw && gw.enabled === false) {
      return res.status(400).json({ error: `${gw.name} is hidden. Pick another payment method.` });
    }

    if (gw && gw.supportsWithdraw === false) {
      return res.status(400).json({
        error: `${gw.name} is not enabled for withdrawals by Admin.`,
      });
    }

    if (!balanceScreenshotUrl || !qrScreenshotUrl) {
      return res.status(400).json({
        error: 'Both screenshots are required: (1) Game Balance Screenshot and (2) Payout Tag / QR Code Screenshot.',
      });
    }

    const numericAmount = Number(amount);
    const playerTickets = await db.listTickets(req.auth.id);
    const rule = cashoutRule(
      playerTickets,
      game,
      settings.withdrawMultiplier,
      settings.minWithdrawFallback
    );

    if (!rule.hasLoad) {
      const minGame = Number(settings.freeplayMinGameBalance ?? 120);
      const pct = Math.min(100, Math.max(0, Number(settings.freeplayCashoutPercent ?? 10)));
      const gameBalance = Number(req.body.gameBalance);
      if (!(gameBalance >= minGame)) {
        const still = Number((minGame - Number(gameBalance || 0)).toFixed(2));
        return res.status(400).json({
          error: `Freeplay cashout needs at least $${minGame.toFixed(2)} in the game. You still need $${still.toFixed(2)} more.`,
        });
      }
      const allowed = Number(((gameBalance * pct) / 100).toFixed(2));
      if (!numericAmount || numericAmount > allowed) {
        return res.status(400).json({
          error: `You can cash out ${pct}% of your $${gameBalance.toFixed(2)} balance, which is $${allowed.toFixed(2)}.`,
        });
      }
    } else {
      const minRequired = rule.minimum;
      if (!numericAmount || numericAmount < minRequired) {
        const still = Number((minRequired - Number(numericAmount || 0)).toFixed(2));
        return res.status(400).json({
          error: rule.hasLoad
            ? `Your minimum cashout on ${game} is $${minRequired.toFixed(2)} (${rule.multiplier}x of $${rule.total.toFixed(2)}). You still need $${still.toFixed(2)} more, then you can cash out.`
            : `Your minimum cashout is $${minRequired.toFixed(2)}. You still need $${still.toFixed(2)} more, then you can cash out.`,
        });
      }
    }

    const ticketId = `WD-${Math.floor(1000 + Math.random() * 9000)}`;

    const ticket = await db.createTicket({
      ticketId,
      userId: String(req.auth.id),
      playerName: user?.name || 'Player',
      type: 'withdraw',
      title: `Manual Cashout $${numericAmount.toFixed(2)} — ${game}`,
      subtitle: `Game ID: ${gameUser} • ${gw?.name || method} → ${payoutTag} • Last Load: $${lastLoad.toFixed(2)}`,
      amount: numericAmount,
      game,
      gameUser,
      method: gw?.name || method,
      payoutTag,
      isManualGateway: true,
      balanceScreenshotUrl,
      qrScreenshotUrl,
      status: 'Processing',
      externalRef: ticketId,
    });

    const agentMsg = await db.createMessage({
      userId: String(req.auth.id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Cashier Desk',
      text: `Cashout request ${ticketId} received.\nGame: **${game}** (ID: \`${gameUser}\`)\nAmount: **$${numericAmount.toFixed(2)}** via ${gw?.name || method} (\`${payoutTag}\`).\n\nWe have your balance and payout screenshots. You will get an update here in chat — typical payout time is about 5–15 minutes.`,
      card: 'ticket-receipt',
      cardData: {
        ticketId,
        ticketType: 'withdraw',
        game,
        amount: numericAmount,
        method: gw?.name || method,
        handle: payoutTag,
      },
    });

    io.to(`user:${req.auth.id}`).emit('ticket:created', ticket);
    io.to(`user:${req.auth.id}`).emit('chat:message', agentMsg);
    io.to('admins').emit('ticket:created', ticket);

    const admins = await db.listAdmins();
    for (const admin of admins) {
      sendPushToUser(admin, {
        title: `💸 Cashout $${numericAmount.toFixed(2)} (${game})`,
        body: `${user?.name} (${gameUser}) via ${gw?.name || method} — 2 screenshots attached`,
        url: adminUiPath(),
        tag: ticketId,
      });
    }

    res.status(201).json({ ticket, message: agentMsg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tickets/issue', requireAuth, async (req, res) => {
  try {
    const {
      category = 'General Issue',
      game = '',
      referenceId = '',
      details = '',
      screenshotUrl = '',
      receiptScreenshotUrl = '',
    } = req.body;
    const issueImage = String(screenshotUrl || receiptScreenshotUrl || '').trim();
    const user = await db.findUserById(req.auth.id);
    const ticketId = `ISS-${Math.floor(1000 + Math.random() * 9000)}`;

    const ticket = await db.createTicket({
      ticketId,
      userId: String(req.auth.id),
      playerName: user?.name || 'Player',
      type: 'issue',
      title: `[URGENT] ${category}${game ? ` — ${game}` : ''}`,
      subtitle: `${referenceId ? `Ref: ${referenceId} • ` : ''}${details || 'Player requested live human support'}`,
      game,
      receiptScreenshotUrl: issueImage,
      status: 'Processing',
      externalRef: referenceId || ticketId,
    });

    if (issueImage) {
      const shotMsg = await db.createMessage({
        userId: String(req.auth.id),
        threadId: 'concierge',
        sender: 'user',
        playerName: user?.name || 'Player',
        text: `[${ticketId}] Issue screenshot attached${details ? `: ${details}` : ''}`,
        attachmentUrl: issueImage,
        attachmentName: `${ticketId}-issue.png`,
      });
      io.to(`user:${req.auth.id}`).emit('chat:message', shotMsg);
      io.to('admins').emit('chat:message', { ...shotMsg, playerName: user?.name });
    }

    const agentMsg = await db.createMessage({
      userId: String(req.auth.id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Live Support',
      text: issueImage
        ? `Priority Support Ticket ${ticketId} created with your screenshot! 🚨 A live human agent has been notified on our Admin Desk and will resolve your issue right here in chat.`
        : `Priority Support Ticket ${ticketId} created! 🚨 A live human agent has been notified on our Admin Desk and will resolve your issue right here in chat.\n\nIf this is a payment issue, please also tap the image icon below to upload your payment screenshot.`,
      card: 'ticket-receipt',
      cardData: {
        ticketId,
        ticketType: 'issue',
        game: game || category,
        handle: referenceId || 'Assigned to Live Agent',
      },
    });

    io.to(`user:${req.auth.id}`).emit('ticket:created', ticket);
    io.to(`user:${req.auth.id}`).emit('chat:message', agentMsg);
    io.to('admins').emit('ticket:created', ticket);

    const admins = await db.listAdmins();
    for (const admin of admins) {
      sendPushToUser(admin, {
        title: `🚨 Urgent Issue (${ticketId})`,
        body: `${user?.name}: ${category} — ${details || (issueImage ? 'Screenshot attached' : 'Needs live agent help')}`,
        url: adminUiPath(),
        tag: ticketId,
      });
    }

    res.status(201).json({ ticket, message: agentMsg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tickets/game-id', requireAuth, async (req, res) => {
  try {
    const { game } = req.body;
    const user = await db.findUserById(req.auth.id);
    const gameDoc = await db.findGameByNameOrSlug(game);
    if (!gameDoc) {
      return res.status(400).json({
        error: 'No connected game found with that name. Add games via Admin Panel → Games & APIs first.',
      });
    }

    // PREVENT DUPLICATE GAME ID REQUESTS PER PLAYER PER GAME
    const userTickets = await db.listTickets(req.auth.id);
    const existing = userTickets.find(
      (t) =>
        t.type === 'game-id' &&
        String(t.game || '').toLowerCase() === gameDoc.name.toLowerCase() &&
        t.status !== 'Rejected'
    );

    if (existing) {
      const hasCreds = Boolean(existing.gameUser);
      const isApiGame =
        Boolean(gameDoc.apiConfig?.isConnected) &&
        String(gameDoc.apiConfig?.provider || '').toLowerCase() !== 'manual';

      // Retry auto-creation if a previous attempt was left Processing without credentials
      if (!hasCreds && existing.status === 'Processing' && isApiGame) {
        let account = null;
        let apiError = '';
        try {
          account = await createGameAccount(gameDoc, user);
        } catch (err) {
          apiError = err.message || 'Game API auto-create failed';
          console.warn(`[GameID Retry] ${gameDoc.name} failed for ${user?.name || req.auth.id}: ${apiError}`);
        }

        if (account?.loginId) {
          const updated = await db.updateTicketStatus(existing.ticketId, 'Completed', '', {
            title: `${gameDoc.name} Account Ready`,
            subtitle: `Login: ${account.loginId}`,
            gameUser: account.loginId,
            gamePassword: account.tempPass || '',
            externalRef: account.externalRef || existing.ticketId,
          });
          const readyMsg = await db.createMessage({
            userId: String(req.auth.id),
            threadId: 'concierge',
            sender: 'agent',
            agentName: 'GameStrike Accounts Desk',
            text: `Your ${gameDoc.name} account is active! Save your credentials below:`,
            card: 'ticket-receipt',
            cardData: {
              ticketId: existing.ticketId,
              ticketType: 'game-id',
              game: gameDoc.name,
              loginId: account.loginId,
              tempPass: account.tempPass,
            },
            quickReplies: [
              { label: `⚡ Auto Deposit for ${gameDoc.name}`, action: 'deposit' },
            ],
          });
          io.to(`user:${req.auth.id}`).emit('ticket:updated', updated);
          io.to(`user:${req.auth.id}`).emit('chat:message', readyMsg);
          io.to('admins').emit('ticket:updated', updated);
          return res.json({ retried: true, ticket: updated, message: readyMsg, account });
        }

        if (apiError) {
          const updatedPending = await db.updateTicketStatus(
            existing.ticketId,
            'Processing',
            apiError,
            { subtitle: `Pending Admin / API (${apiError})` }
          );
          io.to('admins').emit('ticket:updated', updatedPending);
        }
      }

      const existingMsg = await db.createMessage({
        userId: String(req.auth.id),
        threadId: 'concierge',
        sender: 'agent',
        agentName: 'GameStrike Accounts Desk',
        text: hasCreds
          ? `You already have an active **${gameDoc.name}** account! Duplicate requests are disabled — here are your saved credentials:`
          : `You already have a pending **${gameDoc.name}** ID request (${existing.ticketId}). Our Admin Desk is processing it now.`,
        card: 'ticket-receipt',
        cardData: hasCreds
          ? {
              ticketId: existing.ticketId,
              ticketType: 'game-id',
              game: existing.game,
              loginId: existing.gameUser,
              tempPass: existing.gamePassword || '—',
            }
          : {
              ticketId: existing.ticketId,
              ticketType: 'game-id',
              game: existing.game,
              handle: 'Already Pending with Admin',
            },
      });
      io.to(`user:${req.auth.id}`).emit('chat:message', existingMsg);
      return res.json({ alreadyExists: true, ticket: existing, message: existingMsg });
    }

    const ticketId = `ID-${Math.floor(1000 + Math.random() * 9000)}`;
    let account = null;
    let apiError = '';

    try {
      account = await createGameAccount(gameDoc, user);
    } catch (err) {
      apiError = err.message || 'Game API credentials pending';
      console.warn(`[GameID] Live API fallback to Admin Queue for ${gameDoc.name}: ${apiError}`);
    }

    const isAutoReady = Boolean(account?.loginId);

    const ticket = await db.createTicket({
      ticketId,
      userId: String(req.auth.id),
      playerName: user?.name || 'Player',
      type: 'game-id',
      title: isAutoReady
        ? `${gameDoc.name} Account Ready`
        : `New Game ID Request — ${gameDoc.name}`,
      subtitle: isAutoReady
        ? `Login: ${account.loginId}`
        : `Pending Admin / API (${apiError})`,
      adminNote: isAutoReady ? '' : apiError,
      game: gameDoc.name,
      gameUser: account?.loginId || '',
      gamePassword: account?.tempPass || '',
      status: isAutoReady ? 'Completed' : 'Processing',
      externalRef: account?.externalRef || ticketId,
    });

    const agentMsg = await db.createMessage({
      userId: String(req.auth.id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Accounts Desk',
      text: isAutoReady
        ? `Your ${gameDoc.name} account is active! Save your credentials below:`
        : `Your ${gameDoc.name} Game ID request (${ticketId}) has been sent to our live Admin Desk! An agent will send your login credentials right here shortly.`,
      card: 'ticket-receipt',
      cardData: isAutoReady
        ? {
            ticketId,
            ticketType: 'game-id',
            game: gameDoc.name,
            loginId: account.loginId,
            tempPass: account.tempPass,
          }
        : {
            ticketId,
            ticketType: 'game-id',
            game: gameDoc.name,
            handle: 'Pending Admin Provisioning',
          },
      quickReplies: [
        { label: `⚡ Auto Deposit for ${gameDoc.name}`, action: 'deposit' },
      ],
    });

    io.to(`user:${req.auth.id}`).emit('ticket:created', ticket);
    io.to(`user:${req.auth.id}`).emit('chat:message', agentMsg);
    io.to('admins').emit('ticket:created', ticket);

    // Notify Admins on lock-screen & live dashboard
    const admins = await db.listAdmins();
    for (const admin of admins) {
      sendPushToUser(admin, {
        title: `🎮 Game ID Request (${gameDoc.name})`,
        body: `${user?.name || 'Player'} requested a ${gameDoc.name} Game ID (${ticketId})`,
        url: adminUiPath(),
        tag: ticketId,
      });
    }

    res.status(201).json({ ticket, message: agentMsg, account });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// ADMIN PANEL ROUTES
// =========================================================
app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  const revealSecrets = String(req.query.reveal || '') === 'secrets';
  const [players, tickets, games, gateways, settings] = await Promise.all([
    db.listPlayers(),
    db.listTickets(),
    db.listGames(),
    db.listGateways(),
    db.getSettings(),
  ]);
  res.json({
    database: isMongoConnected() ? 'MongoDB Connected' : 'Local JSON Fallback',
    taptapupConnected: Boolean(
      process.env.TAPTAPUP_MERCHANT_ID && process.env.TAPTAPUP_SHARED_SECRET
    ),
    players: mapPlayersForAdmin(players, tickets),
    tickets,
    games: games.map((g) =>
      gameForAdminResponse({ ...g, imageUrl: normalizeGameImageUrl(g.imageUrl) }, revealSecrets)
    ),
    gateways,
    settings: settingsForAdminResponse(settings, revealSecrets),
  });
});

app.get('/api/admin/players/:userId/profile', requireAdmin, async (req, res) => {
  try {
    const player = await db.findUserById(req.params.userId);
    if (!player) return res.status(404).json({ error: 'Player not found' });
    const tickets = await db.listTickets();
    res.json({ player: mapPlayersForAdmin([player], tickets)[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/admin/chat/:userId', requireAdmin, async (req, res) => {
  const messages = await db.listMessagesByUser(req.params.userId);
  res.json({ messages });
});

app.post('/api/admin/chat/:userId/reply', requireAdmin, async (req, res) => {
  try {
    const { text, threadId = 'concierge' } = req.body;
    const targetUser = await db.findUserById(req.params.userId);
    if (!targetUser) return res.status(404).json({ error: 'Player not found' });

    const saved = await db.createMessage({
      userId: String(targetUser._id),
      threadId,
      sender: 'agent',
      agentName: 'GameStrike Live Agent',
      text: text || '',
      attachmentUrl: req.body.attachmentUrl,
      attachmentName: req.body.attachmentName,
      read: false,
    });

    io.to(`user:${targetUser._id}`).emit('chat:message', saved);
    io.to('admins').emit('chat:message', saved);

    await sendPushToUser(targetUser, {
      title: 'GameStrike.io Live Agent',
      body: text || 'Sent you an image',
      url: '/#/chat',
      tag: `reply-${targetUser._id}`,
    });

    res.status(201).json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/chat/:userId', requireAdmin, async (req, res) => {
  try {
    const targetUser = await db.findUserById(req.params.userId);
    if (!targetUser) return res.status(404).json({ error: 'Player not found' });
    const deleted = await db.deleteMessagesByUser(targetUser._id);
    const payload = { userId: String(targetUser._id) };
    io.to(`user:${targetUser._id}`).emit('chat:cleared', payload);
    io.to('admins').emit('chat:cleared', payload);
    res.json({ ok: true, deleted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/tickets/:ticketId/reply', requireAdmin, async (req, res) => {
  try {
    const reply = String(req.body.reply || '').trim();
    if (!reply) return res.status(400).json({ error: 'Write a reply first.' });
    const ticket = await db.findTicketById(req.params.ticketId);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    const player = await db.findUserById(ticket.userId);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    const updated = await db.updateTicketStatus(ticket.ticketId, ticket.status, reply);
    const message = await db.createMessage({
      userId: String(player._id),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Support',
      text: `Reply on ${ticket.ticketId}: ${reply}`,
      read: false,
    });

    io.to(`user:${player._id}`).emit('chat:message', message);
    io.to(`user:${player._id}`).emit('ticket:updated', updated);
    io.to('admins').emit('chat:message', message);
    io.to('admins').emit('ticket:updated', updated);

    const push = await sendPushToUser(player, {
      title: `GameStrike reply · ${ticket.ticketId}`,
      body: reply.slice(0, 180),
      url: '/#/chat',
      tag: `issue-reply-${ticket.ticketId}`,
    });

    let emailSent = false;
    if (String(player.contact || '').includes('@')) {
      const mailed = await sendSupportReplyEmail({
        to: player.contact,
        name: player.name,
        ticketId: ticket.ticketId,
        title: ticket.title,
        reply,
      }).catch((err) => {
        console.warn(`[Support email] ${ticket.ticketId}: ${err.message}`);
        return { sentViaSmtp: false };
      });
      emailSent = Boolean(mailed?.sentViaSmtp);
    }

    res.json({
      ticket: updated,
      message,
      emailSent,
      notified: (push?.webPushSent || 0) + (push?.fcmSent || 0) > 0,
      appNotified: (push?.fcmSent || 0) > 0,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/admin/tickets/:ticketId', requireAdmin, async (req, res) => {
  try {
    const { status, adminNote = '', gameUser, gamePassword } = req.body;
    const extraFields = {};
    if (gameUser) extraFields.gameUser = String(gameUser).trim();
    if (gamePassword) extraFields.gamePassword = String(gamePassword).trim();
    if (gameUser) extraFields.subtitle = `Login: ${String(gameUser).trim()}`;

    const updated = await db.updateTicketStatus(
      req.params.ticketId,
      status,
      adminNote,
      extraFields
    );
    if (!updated) return res.status(404).json({ error: 'Ticket not found' });

    if (status === 'Rejected' && updated.type === 'deposit' && updated.bonusType === 'Welcome Bonus') {
      await db.releaseWelcomeBonus(updated.userId);
    }

    if (status === 'Completed' && updated.type === 'deposit') {
      const playerRec = await db.findUserById(updated.userId);
      const totalToLoad = Number(updated.totalCredit || updated.amount || 0);
      if (playerRec && !updated.walletCredited) {
        await recordDepositCompleted(playerRec, {
          amount: Number(updated.amount || 0),
          bonus: Number(updated.bonusAmount || 0),
          total: totalToLoad,
        });
        await maybeAwardReferralBonus(playerRec, Number(updated.amount || 0));
        try {
          await fulfillDepositToGame({ ...updated, status: 'Completed' });
        } catch (loadErr) {
          await db.updateTicketStatus(updated.ticketId, 'Processing', loadErr.message);
          return res.status(400).json({ error: loadErr.message });
        }
      }
    } else if (status === 'Completed' && updated.type === 'freeplay') {
      const playerRec = await db.findUserById(updated.userId);
      const settings = await db.getSettings();
      if (playerRec && !updated.walletCredited) {
        try {
          await fulfillFreeplayToGame({ ...updated, status: 'Completed' }, playerRec, settings);
        } catch (loadErr) {
          await db.updateTicketStatus(updated.ticketId, 'Processing', loadErr.message);
          return res.status(400).json({ error: loadErr.message });
        }
      }
    }

    const isGameCredentialsReady =
      updated.type === 'game-id' && status === 'Completed' && updated.gameUser;

    const statusMsg = await db.createMessage({
      userId: String(updated.userId),
      threadId: 'concierge',
      sender: 'agent',
      agentName: isGameCredentialsReady ? 'GameStrike Accounts Desk' : 'GameStrike Cashier',
      text: isGameCredentialsReady
        ? `Your ${updated.game} credentials are ready! Tap copy below — they are also saved permanently in your **My Game IDs** panel.`
        : `Ticket ${updated.ticketId} (${updated.title}) status updated to **${status}**! ${adminNote}`.trim(),
      card: isGameCredentialsReady ? 'ticket-receipt' : undefined,
      cardData: isGameCredentialsReady
        ? {
            ticketId: updated.ticketId,
            ticketType: 'game-id',
            game: updated.game,
            loginId: updated.gameUser,
            tempPass: updated.gamePassword || 'Set by Agent',
          }
        : undefined,
    });

    io.to(`user:${updated.userId}`).emit('ticket:updated', updated);
    io.to(`user:${updated.userId}`).emit('chat:message', statusMsg);
    io.to('admins').emit('ticket:updated', updated);

    const player = await db.findUserById(updated.userId);
    if (player) {
      await sendPushToUser(player, {
        title: `GameStrike: ${updated.ticketId} ${status}`,
        body: `${updated.title} is now ${status}.`,
        url: '/#/chat',
        tag: updated.ticketId,
      });
    }

    res.json({ ticket: updated, message: statusMsg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function normalizeGameImageUrl(imageUrl) {
  const s = String(imageUrl || '').trim();
  if (s.startsWith('/api/static/games/')) return `/games/${s.slice('/api/static/games/'.length)}`;
  return s;
}

function posterStorageDirs() {
  const dirs = [
    path.resolve(process.cwd(), '../dist/games'),
    path.resolve(process.cwd(), '../public/games'),
    path.resolve(process.cwd(), 'public/games'),
  ];
  return [...new Set(dirs)];
}

function resolvePublicGamesDir() {
  for (const dir of posterStorageDirs()) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    } catch {
      // try next
    }
  }
  const fallback = posterStorageDirs()[0];
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

function writePosterToAllDirs(fileName, buf) {
  let wrote = false;
  for (const dir of posterStorageDirs()) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, fileName), buf);
      wrote = true;
    } catch {
      // try next
    }
  }
  if (!wrote) throw new Error('Could not save poster file on disk.');
}

function saveGamePosterFromDataUrl(slug, raw) {
  const cleanSlug = String(slug || '')
    .trim()
    .toLowerCase();
  if (!cleanSlug) throw new Error('Game slug required.');
  const match = String(raw || '').match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Upload a PNG, JPG, or WebP poster image.');
  }
  let ext = match[1].toLowerCase();
  if (ext === 'jpeg') ext = 'jpg';
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 5 * 1024 * 1024) {
    throw new Error('Poster must be under 5 MB.');
  }
  const fileName = `${cleanSlug}-poster.${ext}`;
  writePosterToAllDirs(fileName, buf);
  return `/games/${fileName}`;
}

const DEFAULT_GAME_POSTERS = {
  'juwa-777': '/games/juwa-official.png',
  'juwa-2-0': '/games/juwa-2-0-poster.jpg',
  'game-vault-999': '/games/vault-bg.jpg',
  'vegas-sweep': '/games/vegas-sweep-poster.jpg',
  'fire-kirin': '/games/fire-kirin-poster.jpg',
  'cash-frenzy': '/games/cash-frenzy-poster.jpg',
  'cash-machine': '/games/cash-machine-poster.jpg',
  'lucky-stars': '/games/lucky-stars-poster.jpg',
  mafia: '/games/mafia-poster.jpg',
  'mafia-777': '/games/mafia-poster.jpg',
  'mr-all-in-one': '/games/mr-all-in-one-poster.jpg',
  noble: '/games/noble-poster.jpg',
  'noble-777': '/games/noble-poster.jpg',
  'vegas-roll': '/games/vegas-roll-poster.jpg',
  yolo: '/games/yolo-poster.jpg',
  'yolo-777': '/games/yolo-poster.jpg',
  'e-star': '/games/e-star-poster.jpg',
  estar: '/games/e-star-poster.jpg',
  egames: '/games/e-star-poster.jpg',
  'ultra-thunder': '/games/ultra-thunder-poster.jpg',
  ultrathunder: '/games/ultra-thunder-poster.jpg',
  'dragon-fury': '/games/dragon-fury-poster.jpg',
  dragonfury: '/games/dragon-fury-poster.jpg',
  'game-room': '/games/gameroom-poster.svg',
  gameroom: '/games/gameroom-poster.svg',
  'milky-way': '/games/milky-way-poster.svg',
  milkyway: '/games/milky-way-poster.svg',
  'panda-master': '/games/panda-master-poster.svg',
  pandamaster: '/games/panda-master-poster.svg',
  'orion-stars': '/games/orion-stars-poster.svg',
  orionstars: '/games/orion-stars-poster.svg',
};

function resolveDefaultGamePoster(slug, name = '', provider = '') {
  const s = String(slug || '').toLowerCase().trim();
  if (DEFAULT_GAME_POSTERS[s]) return DEFAULT_GAME_POSTERS[s];
  const p = String(provider || '').toLowerCase().trim();
  const n = String(name || '').toLowerCase().trim();
  const combined = `${s} ${n} ${p}`;
  if (combined.includes('e-star') || combined.includes('estar') || combined.includes('egames')) {
    return '/games/e-star-poster.jpg';
  }
  if (combined.includes('ultra thunder') || combined.includes('ultrathunder')) {
    return '/games/ultra-thunder-poster.jpg';
  }
  if (combined.includes('dragon fury') || combined.includes('dragonfury')) {
    return '/games/dragon-fury-poster.jpg';
  }
  if (combined.includes('yolo')) return '/games/yolo-poster.jpg';
  if (combined.includes('fire kirin') || combined.includes('firekirin')) return '/games/fire-kirin-poster.jpg';
  if (combined.includes('cash frenzy') || combined.includes('cashfrenzy')) return '/games/cash-frenzy-poster.jpg';
  if (combined.includes('cash machine') || combined.includes('cashmachine')) return '/games/cash-machine-poster.jpg';
  if (combined.includes('lucky star') || combined.includes('luckystars')) return '/games/lucky-stars-poster.jpg';
  if (combined.includes('mafia')) return '/games/mafia-poster.jpg';
  if (combined.includes('all in one') || combined.includes('mrallinone')) return '/games/mr-all-in-one-poster.jpg';
  if (combined.includes('noble')) return '/games/noble-poster.jpg';
  if (combined.includes('vegas roll') || combined.includes('vegasroll')) return '/games/vegas-roll-poster.jpg';
  if (combined.includes('game room') || combined.includes('gameroom')) return '/games/gameroom-poster.svg';
  if (combined.includes('milky way') || combined.includes('milkyway')) return '/games/milky-way-poster.svg';
  if (combined.includes('panda master') || combined.includes('pandamaster')) return '/games/panda-master-poster.svg';
  if (combined.includes('orion star') || combined.includes('orionstars')) return '/games/orion-stars-poster.svg';
  if (combined.includes('vegas sweep') || combined.includes('vegassweep')) return '/games/vegas-sweep-poster.jpg';
  if (combined.includes('juwa 2') || combined.includes('juwa2')) return '/games/juwa-2-0-poster.jpg';
  if (combined.includes('juwa')) return '/games/juwa-official.png';
  if (combined.includes('vault')) return '/games/vault-bg.jpg';
  return '';
}

app.put('/api/admin/games/:slug', requireAdmin, async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const body = { ...(req.body || {}) };
    const posterDataUrl = body.posterDataUrl || body.dataUrl;
    delete body.posterDataUrl;
    delete body.dataUrl;
    if (posterDataUrl) {
      body.imageUrl = saveGamePosterFromDataUrl(slug, posterDataUrl);
    } else if (!String(body.imageUrl || '').trim()) {
      const autoPoster = resolveDefaultGamePoster(slug, body.name, body.apiConfig?.provider);
      if (autoPoster) body.imageUrl = autoPoster;
    }
    const isVegas =
      slug === 'vegas-sweep' ||
      String(body.name || '')
        .toLowerCase()
        .includes('vegas sweep');
    const isFireKirin =
      slug === 'fire-kirin' ||
      String(body.apiConfig?.provider || '').toLowerCase() === 'firekirin' ||
      String(body.name || '')
        .toLowerCase()
        .includes('fire kirin');
    const isPandaMaster =
      slug === 'panda-master' ||
      String(body.apiConfig?.provider || '').toLowerCase() === 'pandamaster' ||
      String(body.name || '')
        .toLowerCase()
        .includes('panda master');
    const isMilkyWay =
      slug === 'milky-way' ||
      String(body.apiConfig?.provider || '').toLowerCase() === 'milkyway' ||
      String(body.name || '')
        .toLowerCase()
        .includes('milky way');
    if (body.apiConfig) {
      body.apiConfig = await preserveMaskedGameApiSecrets(slug, body.apiConfig);
      const grProvider = String(body.apiConfig.provider || '').toLowerCase();
      if (grProvider === 'gameroom' || grProvider === 'game-room' || slug === 'game-room') {
        body.apiConfig.provider = 'gameroom';
        if (body.apiConfig.agentId) {
          body.apiConfig.agentId = String(body.apiConfig.agentId).toLowerCase().trim();
        }
      }
    }
    if (isMilkyWay) {
      body.apiConfig = { ...(body.apiConfig || {}), provider: 'milkyway' };
      const secret =
        body.apiConfig.apiSecret ||
        body.apiConfig.apiKey ||
        process.env.MILKYWAY_AGENT_PASSWORD ||
        '';
      if (secret && secret !== SECRET_MASK) body.apiConfig.apiSecret = secret;
      const agent = body.apiConfig.agentId || process.env.MILKYWAY_AGENT_NAME || '';
      let base =
        body.apiConfig.baseUrl ||
        process.env.MILKYWAY_BASE_URL ||
        'https://milkywayapp.xyz:8033';
      base = String(base).replace(/\/$/, '').replace('milkywayapp.xyz:8034', 'milkywayapp.xyz:8033');
      body.apiConfig.agentId = String(agent).trim();
      body.apiConfig.baseUrl = base;
      if (body.apiConfig.isConnected !== false) {
        body.apiConfig.isConnected = Boolean(
          body.apiConfig.baseUrl && body.apiConfig.agentId && secret
        );
      }
    }
    if (isPandaMaster) {
      body.apiConfig = { ...(body.apiConfig || {}), provider: 'pandamaster' };
      const secret =
        body.apiConfig.apiSecret ||
        body.apiConfig.apiKey ||
        process.env.PANDAMASTER_AGENT_PASSWORD ||
        '';
      if (secret && secret !== SECRET_MASK) body.apiConfig.apiSecret = secret;
      const agent = body.apiConfig.agentId || process.env.PANDAMASTER_AGENT_NAME || '';
      const base =
        body.apiConfig.baseUrl ||
        process.env.PANDAMASTER_BASE_URL ||
        'https://pandamaster.vip:8034';
      body.apiConfig.agentId = String(agent).trim();
      body.apiConfig.baseUrl = String(base).replace(/\/$/, '');
      if (body.apiConfig.isConnected !== false) {
        body.apiConfig.isConnected = Boolean(
          body.apiConfig.baseUrl && body.apiConfig.agentId && secret
        );
      }
    }
    if (isFireKirin) {
      body.apiConfig = { ...(body.apiConfig || {}), provider: 'firekirin' };
      const secret =
        body.apiConfig.apiSecret ||
        body.apiConfig.apiKey ||
        process.env.FIREKIRIN_AGENT_PASSWORD ||
        '';
      if (secret && secret !== SECRET_MASK) body.apiConfig.apiSecret = secret;
      const agent = body.apiConfig.agentId || process.env.FIREKIRIN_AGENT_NAME || '';
      const base =
        body.apiConfig.baseUrl ||
        process.env.FIREKIRIN_BASE_URL ||
        'https://firekirin.xyz:8034';
      body.apiConfig.agentId = String(agent).trim();
      body.apiConfig.baseUrl = String(base).replace(/\/$/, '');
      if (body.apiConfig.isConnected !== false) {
        body.apiConfig.isConnected = Boolean(
          body.apiConfig.baseUrl && body.apiConfig.agentId && secret
        );
      }
    }
    if (isVegas) {
      body.apiConfig = { ...(body.apiConfig || {}), provider: 'vegassweep' };
      const secret =
        body.apiConfig.apiSecret ||
        body.apiConfig.apiKey ||
        process.env.VEGAS_SWEEP_SECRET_KEY ||
        '';
      if (secret && secret !== SECRET_MASK) body.apiConfig.apiSecret = secret;
      const agent = body.apiConfig.agentId || process.env.VEGAS_SWEEP_AGENT_ID || '';
      const base =
        body.apiConfig.baseUrl ||
        process.env.VEGAS_SWEEP_BASE_URL ||
        'https://apius.lasvegassweeps.com';
      body.apiConfig.agentId = String(agent);
      body.apiConfig.baseUrl = String(base).replace(/\/$/, '');
      if (body.apiConfig.isConnected !== false) {
        body.apiConfig.isConnected = Boolean(
          body.apiConfig.baseUrl && body.apiConfig.agentId && secret
        );
      }
    }
    const saved = await db.upsertGame(slug, { ...body, slug });
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/games/:slug/poster', requireAdmin, async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const imageUrl = saveGamePosterFromDataUrl(slug, req.body?.dataUrl);
    const saved = await db.upsertGame(slug, { imageUrl });
    res.json({ imageUrl, game: saved });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/admin/games/:slug', requireAdmin, async (req, res) => {
  try {
    await db.deleteGame(req.params.slug);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// LIVE GAME API OPERATIONS (Juwa, Game Vault, Vegas Sweep, Fire Kirin & Agent-JWT APIs)
// =========================================================
app.post('/api/admin/tickets/:ticketId/auto-create-game-id', requireAdmin, async (req, res) => {
  try {
    const ticket = await db.findTicketById(req.params.ticketId);
    if (!ticket) return res.status(404).json({ error: 'Ticket not found' });
    if (ticket.type !== 'game-id') {
      return res.status(400).json({ error: 'Ticket is not a Game ID request.' });
    }
    const gameDoc = await db.findGameByNameOrSlug(ticket.game);
    if (!gameDoc) {
      return res.status(404).json({ error: `Game "${ticket.game}" not found.` });
    }
    const player = await db.findUserById(ticket.userId);
    const account = await createGameAccount(gameDoc, player || { name: ticket.playerName || 'player' });

    const updated = await db.updateTicketStatus(ticket.ticketId, 'Completed', '', {
      title: `${gameDoc.name} Account Ready`,
      subtitle: `Login: ${account.loginId}`,
      gameUser: account.loginId,
      gamePassword: account.tempPass || '',
      externalRef: account.externalRef || ticket.ticketId,
    });

    const statusMsg = await db.createMessage({
      userId: String(ticket.userId),
      threadId: 'concierge',
      sender: 'agent',
      agentName: 'GameStrike Accounts Desk',
      text: `Your ${gameDoc.name} credentials are ready! Tap copy below — they are also saved permanently in your **My Game IDs** panel.`,
      card: 'ticket-receipt',
      cardData: {
        ticketId: ticket.ticketId,
        ticketType: 'game-id',
        game: gameDoc.name,
        loginId: account.loginId,
        tempPass: account.tempPass || '—',
      },
      quickReplies: [{ label: `⚡ Auto Deposit for ${gameDoc.name}`, action: 'deposit' }],
    });

    io.to(`user:${ticket.userId}`).emit('ticket:updated', updated);
    io.to(`user:${ticket.userId}`).emit('chat:message', statusMsg);
    io.to('admins').emit('ticket:updated', updated);

    if (player) {
      await sendPushToUser(player, {
        title: `🎮 ${gameDoc.name} ID Ready`,
        body: `Your ${gameDoc.name} login (${account.loginId}) is active!`,
        url: '/#/chat',
        tag: ticket.ticketId,
      });
    }

    res.json({ ok: true, ticket: updated, account, message: statusMsg });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/games/test-connection', requireAdmin, async (req, res) => {
  try {
    const slug = String(req.body?.slug || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    let apiConfig = { ...(req.body?.apiConfig || {}) };
    if (slug) {
      apiConfig = await preserveMaskedGameApiSecrets(slug, apiConfig);
    }
    const data = await getGameAgentBalance({ slug, name, apiConfig });
    const extra = {};
    const terminalProvider = String(apiConfig.provider || '').toLowerCase();
    if (slug === 'fire-kirin' || terminalProvider === 'firekirin') {
      try {
        const { fireKirinGetGameList } = await import('./services/fireKirinService.js');
        const gl = await fireKirinGetGameList(apiConfig);
        extra.terminalGameCount = gl.count;
        extra.protocol = 'FireKirin FK API 260828';
      } catch {
        extra.protocol = 'FireKirin FK API 260828';
      }
    }
    if (slug === 'panda-master' || terminalProvider === 'pandamaster') {
      try {
        const { fireKirinGetGameList } = await import('./services/fireKirinService.js');
        const gl = await fireKirinGetGameList(apiConfig);
        extra.terminalGameCount = gl.count;
        extra.protocol = 'Panda Master PM Game API v1.0';
      } catch {
        extra.protocol = 'Panda Master PM Game API v1.0';
      }
    }
    if (slug === 'milky-way' || terminalProvider === 'milkyway') {
      try {
        const { fireKirinGetGameList } = await import('./services/fireKirinService.js');
        const gl = await fireKirinGetGameList(apiConfig);
        extra.terminalGameCount = gl.count;
        extra.protocol = 'Milky Way MW Terminal API v1.2.3';
      } catch {
        extra.protocol = 'Milky Way MW Terminal API v1.2.3';
      }
    }
    res.json({ ok: true, game: name || slug, ...data, ...extra });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/admin/games/test-create-id', requireAdmin, async (req, res) => {
  try {
    const slug = String(req.body?.slug || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    let apiConfig = { ...(req.body?.apiConfig || {}) };
    if (slug) {
      apiConfig = await preserveMaskedGameApiSecrets(slug, apiConfig);
    }
    const account = await createGameAccount(
      { slug, name, apiConfig },
      { name: 'gstest', username: 'gstest' }
    );
    res.json({ ok: true, game: name || slug, ...account });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.get('/api/admin/games/:slug/agent-balance', requireAdmin, async (req, res) => {
  try {
    const game = await db.findGameByNameOrSlug(req.params.slug);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    const data = await getGameAgentBalance(game);
    res.json({ game: game.name, ...data });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/games/:slug/player-balance', requireAdmin, async (req, res) => {
  try {
    const game = await db.findGameByNameOrSlug(req.params.slug);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    const data = await getGamePlayerBalance(game, req.body.loginId || req.body.userId);
    res.json({ game: game.name, ...data });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/games/:slug/player-balance', requireAuth, async (req, res) => {
  try {
    const game = await db.findGameByNameOrSlug(req.params.slug);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    const loginId = req.body.loginId || req.body.userId;
    const isAdmin = req.auth.role === 'admin';
    if (
      !isAdmin &&
      !(await playerOwnsGameLogin(req.auth.id, game.name, loginId))
    ) {
      return res.status(403).json({ error: 'Game ID not linked to your account.' });
    }
    const data = await getGamePlayerBalance(game, loginId);
    res.json({ game: game.name, ...data });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/games/:slug/reset-password', requireAuth, async (req, res) => {
  try {
    const game = await db.findGameByNameOrSlug(req.params.slug);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    const loginId = req.body.loginId || req.body.userId;
    const isAdmin = req.auth.role === 'admin';
    if (
      !isAdmin &&
      !(await playerOwnsGameLogin(req.auth.id, game.name, loginId))
    ) {
      return res.status(403).json({ error: 'Game ID not linked to your account.' });
    }
    const data = await resetGamePassword(game, loginId, req.body.newPassword);
    res.json({ game: game.name, ...data });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Inbound webhook for YOLO H5 exit callbacks (back_url)
app.post('/api/webhooks/yolo/exit', (_req, res) => {
  res.status(200).json({ code: 200, message: 'Received' });
});

app.post('/api/admin/games/:slug/force-offline', requireAdmin, async (req, res) => {
  try {
    const game = await db.findGameByNameOrSlug(req.params.slug);
    if (!game) return res.status(404).json({ error: 'Game not found' });
    const data = await forceGamePlayerOffline(game, req.body.loginId || req.body.userId);
    res.json({ game: game.name, ...data });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/admin/gateways/:slug', requireAdmin, async (req, res) => {
  try {
    const saved = await db.upsertGateway(req.params.slug, req.body);
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


function isCodeGateway(gateway) {
  if (!gateway) return false;
  return Boolean(gateway.apiConfig?.isConnected) || API_GATEWAY_SLUGS.has(String(gateway.slug || '').toLowerCase());
}

app.patch('/api/admin/gateways/:slug/visibility', requireAdmin, async (req, res) => {
  try {
    const current = await db.findGatewayByNameOrSlug(req.params.slug);
    if (!current) return res.status(404).json({ error: 'Payment method not found.' });
    const saved = await db.upsertGateway(current.slug, { enabled: req.body.enabled !== false });
    res.json(saved);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/admin/gateways/:slug', requireAdmin, async (req, res) => {
  try {
    const current = await db.findGatewayByNameOrSlug(req.params.slug);
    if (!current) return res.status(404).json({ error: 'Payment method not found.' });
    if (isCodeGateway(current)) {
      return res.status(400).json({ error: 'API payment methods can be hidden, not deleted.' });
    }
    await db.deleteGateway(current.slug);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================
// SOCKET.IO (REAL-TIME MESSAGES + LIVE TYPING INDICATORS)
// =========================================================
io.on('connection', (socket) => {
  socket.on('auth:join', async ({ token }) => {
    try {
      const payload = jwt.verify(token, getJwtSecret());
      const u = await db.findUserById(payload.id);
      if (!u || Number(u.tokenVersion || 0) !== Number(payload.tv ?? 0)) {
        socket.emit('auth:expired');
        return;
      }
      socket.data.userId = payload.id;
      socket.data.role = payload.role;
      if (payload.role === 'admin') socket.join('admins');
      else socket.join(`user:${payload.id}`);
    } catch {
      socket.emit('auth:expired');
    }
  });

  // Live typing indicator: Player -> Admin OR Admin -> Player
  socket.on('chat:typing', ({ targetUserId, isTyping }) => {
    if (socket.data.role === 'admin' && targetUserId) {
      io.to(`user:${targetUserId}`).emit('chat:typing', { sender: 'agent', isTyping: Boolean(isTyping) });
    } else if (socket.data.userId) {
      io.to('admins').emit('chat:typing', {
        userId: String(socket.data.userId),
        sender: 'user',
        isTyping: Boolean(isTyping),
      });
    }
  });
});

// =========================================================
// ADMIN SUSPEND & DEVICE BLOCK (WINNING HEAVEN STYLE)
// =========================================================
app.post('/api/admin/players/:userId/toggle-suspend', requireAdmin, async (req, res) => {
  try {
    const { status, reason } = req.body;
    const updated = await db.toggleUserSuspension(req.params.userId, status, reason);
    if (!updated) return res.status(404).json({ error: 'Player not found.' });

    // If suspended, disconnect user's active sockets immediately!
    if (updated.status === 'suspended') {
      io.to(`user:${updated._id}`).emit('auth:revoked', {
        reason: updated.deviceBlockReason || 'Account suspended by admin.',
      });
    }

    io.to('admins').emit('player:updated', sanitizeUser(updated));
    res.json({ ok: true, player: sanitizeUser(updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/devices/unblock', requireAdmin, async (req, res) => {
  try {
    const { deviceId, deviceFingerprint, ip } = req.body;
    await db.unblockDevice({ deviceId, deviceFingerprint, ip });
    res.json({ ok: true, message: 'Device unblocked successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Broadcast Socket & Server Initialization
initPushService();
await initDatabase();

try {
  getJwtSecret();
} catch (err) {
  console.error(`[Auth] ${err.message}`);
  if (isProd) process.exit(1);
}

const ADMIN_HASH = adminUiPath();

server.listen(PORT, () => {
  console.log(`\n⚡ GameStrike.io Backend running on http://localhost:${PORT}`);
  console.log(
    `   TapTapUp API: ${process.env.TAPTAPUP_MERCHANT_ID && process.env.TAPTAPUP_SHARED_SECRET ? 'CONFIGURED' : 'NOT SET'}`
  );
  console.log(`   Admin UI path: ${ADMIN_HASH}`);
});
