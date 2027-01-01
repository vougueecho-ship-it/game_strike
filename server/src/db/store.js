import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Message } from '../models/Message.js';
import { Ticket } from '../models/Ticket.js';
import { Game } from '../models/Game.js';
import { PaymentGateway } from '../models/PaymentGateway.js';
import { BlockedDevice } from '../models/BlockedDevice.js';

const LOCAL_DB_PATH = path.resolve(process.cwd(), 'data', 'local-db.json');

// Only games with real APIs you provide are registered here
const SEED_GAMES = [
  {
    slug: 'juwa-777',
    name: 'Juwa 777',
    tag: 'Official API',
    category: 'Hot',
    platforms: ['iOS', 'Android'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#1D4ED8',
    accentTo: '#06B6D4',
    initials: 'JW',
    imageUrl: '/games/juwa-official.png',
    downloadUrl: 'https://dl.juwa777.com',
    enabled: true,
    apiConfig: {
      provider: 'juwa777',
      baseUrl: process.env.JUWA_BASE_URL || 'https://external.juwa777.com',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.JUWA_AGENT_ID || '',
      isConnected: true,
    },
  },
  {
    slug: 'juwa-2-0',
    name: 'Juwa 2.0',
    tag: 'Official API',
    category: 'Hot',
    platforms: ['iOS', 'Android'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#7C3AED',
    accentTo: '#2563EB',
    initials: 'J2',
    imageUrl: '/games/juwa-2-0-poster.jpg',
    downloadUrl: process.env.JUWA2_DOWNLOAD_URL || 'https://juwa2.com',
    enabled: true,
    apiConfig: {
      provider: 'juwa20',
      baseUrl: process.env.JUWA2_BASE_URL || '',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.JUWA2_AGENT_ID || '',
      isConnected: Boolean(
        process.env.JUWA2_BASE_URL && process.env.JUWA2_AGENT_ID && process.env.JUWA2_SECRET_KEY
      ),
    },
  },
  {
    slug: 'game-vault-999',
    name: 'Game Vault 999',
    tag: 'Official API',
    category: 'Slots',
    platforms: ['iOS', 'Android', 'Web'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#0F766E',
    accentTo: '#06B6D4',
    initials: 'GV',
    imageUrl: '/games/vault-bg.jpg',
    downloadUrl: 'https://download.gamevault999.com/',
    enabled: true,
    apiConfig: {
      provider: 'gamevault999',
      baseUrl: process.env.GAMEVAULT_BASE_URL || 'https://apius.gamevault999.com',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.GAMEVAULT_AGENT_ID || '',
      isConnected: true,
    },
  },
  {
    slug: 'milky-way',
    name: 'Milky Way',
    tag: 'Official API',
    category: 'Hot',
    platforms: ['iOS', 'Android', 'Web'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#4C1D95',
    accentTo: '#A78BFA',
    initials: 'MW',
    imageUrl: '/games/milky-way-poster.svg',
    downloadUrl: process.env.MILKYWAY_DOWNLOAD_URL || 'https://milkywayapp.xyz',
    enabled: true,
    apiConfig: {
      provider: 'milkyway',
      baseUrl: process.env.MILKYWAY_BASE_URL || 'https://milkywayapp.xyz:8033',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.MILKYWAY_AGENT_NAME || '',
      isConnected: Boolean(
        (process.env.MILKYWAY_BASE_URL || 'https://milkywayapp.xyz:8033') &&
          process.env.MILKYWAY_AGENT_NAME &&
          process.env.MILKYWAY_AGENT_PASSWORD
      ),
    },
  },
  {
    slug: 'panda-master',
    name: 'Panda Master',
    tag: 'Official API',
    category: 'Fish Tables',
    platforms: ['iOS', 'Android', 'Web'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#166534',
    accentTo: '#F472B6',
    initials: 'PM',
    imageUrl: '/games/panda-master-poster.svg',
    downloadUrl: process.env.PANDAMASTER_DOWNLOAD_URL || 'https://pandamaster.vip',
    enabled: true,
    apiConfig: {
      provider: 'pandamaster',
      baseUrl: process.env.PANDAMASTER_BASE_URL || 'https://pandamaster.vip:8034',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.PANDAMASTER_AGENT_NAME || '',
      isConnected: Boolean(
        (process.env.PANDAMASTER_BASE_URL || 'https://pandamaster.vip:8034') &&
          process.env.PANDAMASTER_AGENT_NAME &&
          process.env.PANDAMASTER_AGENT_PASSWORD
      ),
    },
  },
  {
    slug: 'fire-kirin',
    name: 'Fire Kirin',
    tag: 'Official API',
    category: 'Fish Tables',
    platforms: ['iOS', 'Android', 'Web'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#EA580C',
    accentTo: '#06B6D4',
    initials: 'FK',
    imageUrl: '/games/fire-kirin-poster.jpg',
    downloadUrl: 'https://play.firekirin.xyz',
    enabled: true,
    apiConfig: {
      provider: 'firekirin',
      baseUrl: process.env.FIREKIRIN_BASE_URL || 'https://firekirin.xyz:8034',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.FIREKIRIN_AGENT_NAME || '',
      isConnected: Boolean(
        (process.env.FIREKIRIN_BASE_URL || 'https://firekirin.xyz:8034') &&
          process.env.FIREKIRIN_AGENT_NAME &&
          process.env.FIREKIRIN_AGENT_PASSWORD
      ),
    },
  },
  {
    slug: 'vegas-sweep',
    name: 'Vegas Sweep',
    tag: 'Official API',
    category: 'Hot',
    platforms: ['iOS', 'Android'],
    minDeposit: 5,
    playersOnline: 0,
    accentFrom: '#B91C1C',
    accentTo: '#F59E0B',
    initials: 'VS',
    imageUrl: '/games/vegas-sweep-poster.jpg',
    downloadUrl: process.env.VEGAS_SWEEP_DOWNLOAD_URL || 'https://m.lasvegassweeps.com',
    enabled: true,
    apiConfig: {
      provider: 'vegassweep',
      baseUrl: process.env.VEGAS_SWEEP_BASE_URL || '',
      apiKey: '',
      apiSecret: '',
      agentId: process.env.VEGAS_SWEEP_AGENT_ID || '',
      isConnected: Boolean(
        process.env.VEGAS_SWEEP_BASE_URL &&
          process.env.VEGAS_SWEEP_AGENT_ID &&
          process.env.VEGAS_SWEEP_SECRET_KEY
      ),
    },
  },
];

// TapTapUp automated checkout (https://taptapup.com/developers/docs/)
const TAPTAPUP_API_BASE = process.env.TAPTAPUP_API_BASE || 'https://taptapup.xyz/api/v1';
const SEED_GATEWAYS = [
  {
    slug: 'cashapp',
    name: 'Cash App',
    handle: 'TapTapUp — Cash App',
    badge: 'Instant',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 500,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: true,
    color: '#10B981',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'applepay',
    name: 'Apple Pay',
    handle: 'TapTapUp — Apple Pay',
    badge: 'Wallet',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 200,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#2563EB',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'googlepay',
    name: 'Google Pay',
    handle: 'TapTapUp — Google Pay',
    badge: 'Wallet',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 200,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#4285F4',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'credit',
    name: 'Credit / Debit Card',
    handle: 'TapTapUp — Card Checkout',
    badge: 'Card',
    eta: 'Instant Auto',
    minAmount: 5,
    maxAmount: 100,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#7C3AED',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'paypal',
    name: 'PayPal',
    handle: 'TapTapUp — PayPal',
    badge: 'PayPal',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 100,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#003087',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'chime-instant',
    name: 'Chime (Instant)',
    handle: 'TapTapUp — Chime Checkout',
    badge: 'Chime Auto',
    eta: 'Instant Auto',
    minAmount: 20,
    maxAmount: 500,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#22C55E',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'wallet',
    name: 'Bitcoin (BTC)',
    handle: 'TapTapUp — BTC Lightning',
    badge: 'Crypto',
    eta: 'Instant Auto',
    minAmount: 5,
    maxAmount: 500,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: true,
    color: '#06B6D4',
    enabled: true,
    apiConfig: {
      provider: 'taptapup',
      baseUrl: TAPTAPUP_API_BASE,
      apiKey: '',
      webhookSecret: '',
      isConnected: true,
    },
  },
  {
    slug: 'chime',
    name: 'Chime (Manual)',
    handle: '$GameStrike-Chime',
    badge: 'Manual Verify',
    eta: '2–5 mins',
    minAmount: 10,
    maxAmount: 2500,
    fee: '0% Fee',
    supportsDeposit: true,
    supportsWithdraw: true,
    color: '#15803D',
    enabled: true,
    apiConfig: {
      provider: 'manual',
      baseUrl: '',
      apiKey: '',
      webhookSecret: '',
      isConnected: false,
    },
  },
];

const DEFAULT_SETTINGS = {
  welcomeBonusPercent: 100,
  regularBonusPercent: 20,
  referralBonus: 10,
  freeplayMinWithdraw: 30,
  freeplayMaxWithdraw: 100,
  withdrawMultiplier: 3,
  minWithdrawFallback: 20,
  enforceDeviceLimit: true,
  dailyBonusPercent: 10,
  dailyBonusLabel: "Today's Bonus",
  dailyOfferText: "Today's offer is live — extra bonus on your next deposit",
  freeplayAmount: 5,
  freeplayMinGameBalance: 120,
  freeplayCashoutPercent: 10,
  freeplayDepositsBetweenClaims: 15,
  freeplayDepositAmountRequired: 15,
  freeplayFromEmails: '',
  freeplayMailboxes: [],
};

let useMongo = false;
let localState = {
  users: [],
  messages: [],
  tickets: [],
  games: [],
  gateways: [],
  processedEvents: [],
  blockedDevices: [],
  settings: { ...DEFAULT_SETTINGS },
  otps: {},
};

function saveLocal() {
  throw new Error('Local JSON storage is disabled. All GameStrike data is stored in MongoDB.');
}

function loadLocal() {
  try {
    if (fs.existsSync(LOCAL_DB_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_DB_PATH, 'utf-8'));
      localState = {
        users: parsed.users || [],
        messages: parsed.messages || [],
        tickets: parsed.tickets || [],
        games: parsed.games || [],
        gateways: parsed.gateways || [],
        processedEvents: parsed.processedEvents || [],
        blockedDevices: parsed.blockedDevices || [],
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        otps: parsed.otps || {},
      };
    }
  } catch {
    // ignore corrupt local file
  }
}

export function isMongoConnected() {
  return useMongo;
}

const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);
const Setting = mongoose.models.Setting || mongoose.model('Setting', settingSchema);

const otpSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    code: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);
const Otp = mongoose.models.Otp || mongoose.model('Otp', otpSchema);

const processedEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);
const ProcessedEvent =
  mongoose.models.ProcessedEvent || mongoose.model('ProcessedEvent', processedEventSchema);

function withoutLocalId(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const copy = { ...doc };
  delete copy._id;
  return copy;
}

async function importLocalFileOnce() {
  if (!fs.existsSync(LOCAL_DB_PATH)) return;
  if ((await User.countDocuments()) > 0) return;

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(LOCAL_DB_PATH, 'utf-8'));
  } catch (err) {
    console.warn(`[DB] Previous local file could not be read (${err.message}).`);
    return;
  }

  const users = (parsed.users || []).map(withoutLocalId).filter((u) => u?.contact && u?.passwordHash);
  if (users.length) {
    await User.insertMany(users, { ordered: false }).catch((err) => {
      console.warn(`[DB] User import skipped: ${err.message}`);
    });
  }
  const games = (parsed.games || []).map(withoutLocalId).filter((g) => g?.slug);
  if (games.length && (await Game.countDocuments()) === 0) {
    await Game.insertMany(games, { ordered: false }).catch((err) => {
      console.warn(`[DB] Game import skipped: ${err.message}`);
    });
  }
  const gateways = (parsed.gateways || []).map(withoutLocalId).filter((g) => g?.slug);
  if (gateways.length && (await PaymentGateway.countDocuments()) === 0) {
    await PaymentGateway.insertMany(gateways, { ordered: false }).catch((err) => {
      console.warn(`[DB] Gateway import skipped: ${err.message}`);
    });
  }
  const tickets = (parsed.tickets || []).map(withoutLocalId).filter((t) => t?.ticketId);
  if (tickets.length) {
    await Ticket.insertMany(tickets, { ordered: false }).catch((err) => {
      console.warn(`[DB] Ticket import skipped: ${err.message}`);
    });
  }
  const messages = (parsed.messages || []).map(withoutLocalId);
  if (messages.length) {
    await Message.insertMany(messages, { ordered: false }).catch((err) => {
      console.warn(`[DB] Message import skipped: ${err.message}`);
    });
  }
  const blocked = (parsed.blockedDevices || []).map(withoutLocalId);
  if (blocked.length) {
    await BlockedDevice.insertMany(blocked, { ordered: false }).catch((err) => {
      console.warn(`[DB] Block list import skipped: ${err.message}`);
    });
  }
  if (parsed.settings && typeof parsed.settings === 'object') {
    await Setting.findOneAndUpdate(
      { key: 'platform_settings' },
      { $set: { value: { ...DEFAULT_SETTINGS, ...parsed.settings } } },
      { upsert: true }
    );
  }
  for (const [key, entry] of Object.entries(parsed.otps || {})) {
    if (!entry?.code || Date.now() > Number(entry.expiresAt)) continue;
    await Otp.updateOne(
      { key },
      { code: String(entry.code), expiresAt: new Date(Number(entry.expiresAt)) },
      { upsert: true }
    );
  }
  for (const eventId of parsed.processedEvents || []) {
    if (!eventId) continue;
    await ProcessedEvent.updateOne({ eventId: String(eventId) }, { eventId: String(eventId) }, { upsert: true });
  }

  if (users.length && (await User.countDocuments()) === 0) {
    console.warn('[DB] Local records stayed in the old file because the user import did not land. New saves still go only to MongoDB.');
    return;
  }

  fs.unlinkSync(LOCAL_DB_PATH);
  console.log('[DB] Previous local records were imported into MongoDB and the JSON file was removed.');
}

export async function initDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required. GameStrike does not use a local or JSON database.');
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  } catch (err) {
    useMongo = false;
    console.error(
      `[DB] MongoDB is required and was not reachable (${err.message}). GameStrike does not save data anywhere else.`
    );
    throw err;
  }

  useMongo = true;
  console.log('[DB] Connected to MongoDB');
  mongoose.connection.on('error', (err) => {
    console.warn('[DB Error] MongoDB connection error:', err.message);
  });

  await seedInitialData();
}

/** Live admin login follows server/.env ADMIN_EMAIL + ADMIN_PASSWORD (synced into Mongo on each start). */
async function syncAdminCredentialsFromEnv() {
  if (!useMongo) return;

  const adminEmail = String(process.env.ADMIN_EMAIL || '')
    .toLowerCase()
    .trim();
  const adminPass = String(process.env.ADMIN_PASSWORD || '');
  if (!adminEmail.includes('@') || !adminPass) return;

  const playerUsingEmail = await User.findOne({ contact: adminEmail, role: { $ne: 'admin' } });
  if (playerUsingEmail) {
    console.warn(
      `[Auth] ADMIN_EMAIL (${adminEmail}) is already a player account — set a different admin email in .env.`
    );
    return;
  }

  let admin = await User.findOne({ role: 'admin' }).sort({ createdAt: 1 });
  const passMatches = (hash) => bcrypt.compare(adminPass, hash || '');

  if (admin) {
    const needsEmail = admin.contact !== adminEmail;
    const needsPass = !(await passMatches(admin.passwordHash));
    if (!needsEmail && !needsPass) return;

    if (needsEmail) admin.contact = adminEmail;
    if (needsPass) {
      admin.passwordHash = await bcrypt.hash(adminPass, 10);
      admin.tokenVersion = Number(admin.tokenVersion || 0) + 1;
    }
    await admin.save();
    console.log('[Auth] Admin login synced from .env (ADMIN_EMAIL / ADMIN_PASSWORD).');
    return;
  }

  const existing = await User.findOne({ contact: adminEmail });
  if (existing) {
    existing.role = 'admin';
    if (!(await passMatches(existing.passwordHash))) {
      existing.passwordHash = await bcrypt.hash(adminPass, 10);
      existing.tokenVersion = Number(existing.tokenVersion || 0) + 1;
    }
    await existing.save();
    console.log('[Auth] User promoted to admin from .env.');
    return;
  }

  await User.create({
    playerCode: 'ADMIN-001',
    name: 'GameStrike Admin',
    username: '@admin',
    contact: adminEmail,
    passwordHash: await bcrypt.hash(adminPass, 10),
    role: 'admin',
    tier: 'VIP Strike',
  });
  console.log('[Auth] Admin account created from .env.');
}

async function seedInitialData() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@gamestrike.io').toLowerCase();
  const adminPass = process.env.ADMIN_PASSWORD || 'Admin@1234';

  if (useMongo) {
    const hasUsers = (await User.countDocuments()) > 0;
    if (!hasUsers) {
      const adminExists = await User.findOne({ contact: adminEmail });
      if (!adminExists) {
        await User.create({
          playerCode: 'ADMIN-001',
          name: 'GameStrike Admin',
          username: '@admin',
          contact: adminEmail,
          passwordHash: await bcrypt.hash(adminPass, 10),
          role: 'admin',
          tier: 'VIP Strike',
        });
      }
    }
    await syncAdminCredentialsFromEnv();
    for (const game of SEED_GAMES) {
      await Game.updateOne({ slug: game.slug }, { $setOnInsert: game }, { upsert: true });
      if (game.imageUrl) {
        await Game.updateOne(
          { slug: game.slug, $or: [{ imageUrl: { $exists: false } }, { imageUrl: '' }] },
          { $set: { imageUrl: game.imageUrl } }
        );
      }
    }
    if ((await PaymentGateway.countDocuments()) === 0) {
      await PaymentGateway.insertMany(SEED_GATEWAYS);
    }
    await migrateLegacyCashTapGateways();
    await ensureIndividualTapTapUpGateways();
    await ensureVegasSweepGameConfig();
    await ensureFireKirinGameConfig();
    await ensurePandaMasterGameConfig();
    await ensureMilkyWayGameConfig();
    return;
  }
  throw new Error('MongoDB is required. Local JSON storage is disabled.');
}

/** Upsert Vegas Sweep catalog row and sync API fields from server/.env when set. */
async function ensureVegasSweepGameConfig() {
  if (!useMongo) return;

  const seed = SEED_GAMES.find((g) => g.slug === 'vegas-sweep');
  if (!seed) return;

  await Game.updateOne({ slug: 'vegas-sweep' }, { $setOnInsert: seed }, { upsert: true });

  const base = (process.env.VEGAS_SWEEP_BASE_URL || '').trim();
  const agent = (process.env.VEGAS_SWEEP_AGENT_ID || '').trim();
  const secret = (process.env.VEGAS_SWEEP_SECRET_KEY || '').trim();
  const download = (process.env.VEGAS_SWEEP_DOWNLOAD_URL || '').trim();

  const patch = { 'apiConfig.provider': 'vegassweep' };
  if (base) patch['apiConfig.baseUrl'] = base.replace(/\/$/, '');
  if (agent) patch['apiConfig.agentId'] = agent;
  if (secret) patch['apiConfig.apiSecret'] = secret;
  if (download) patch.downloadUrl = download;
  if (base && agent && secret) {
    patch['apiConfig.isConnected'] = true;
    patch.enabled = true;
  }

  if (Object.keys(patch).length) {
    await Game.updateOne({ slug: 'vegas-sweep' }, { $set: patch });
  }
}

/** Upsert Fire Kirin (FK Game API 260828) and sync credentials from server/.env when set. */
async function ensureFireKirinGameConfig() {
  if (!useMongo) return;

  const seed = SEED_GAMES.find((g) => g.slug === 'fire-kirin');
  if (!seed) return;

  await Game.updateOne({ slug: 'fire-kirin' }, { $setOnInsert: seed }, { upsert: true });

  const base =
    (process.env.FIREKIRIN_BASE_URL || 'https://firekirin.xyz:8034').trim();
  const agent = (process.env.FIREKIRIN_AGENT_NAME || '').trim();
  const secret = (process.env.FIREKIRIN_AGENT_PASSWORD || '').trim();
  const download = (process.env.FIREKIRIN_DOWNLOAD_URL || 'https://play.firekirin.xyz').trim();

  const patch = { 'apiConfig.provider': 'firekirin' };
  if (base) patch['apiConfig.baseUrl'] = base.replace(/\/$/, '');
  if (agent) patch['apiConfig.agentId'] = agent;
  if (secret) patch['apiConfig.apiSecret'] = secret;
  if (download) patch.downloadUrl = download;
  if (base && agent && secret) {
    patch['apiConfig.isConnected'] = true;
    patch.enabled = true;
  }

  if (Object.keys(patch).length) {
    await Game.updateOne({ slug: 'fire-kirin' }, { $set: patch });
  }
}

/** Upsert Panda Master (PM Game API v1.0) — separate credentials/host from Fire Kirin. */
async function ensurePandaMasterGameConfig() {
  if (!useMongo) return;

  const seed = SEED_GAMES.find((g) => g.slug === 'panda-master');
  if (!seed) return;

  await Game.updateOne({ slug: 'panda-master' }, { $setOnInsert: seed }, { upsert: true });

  const base = (process.env.PANDAMASTER_BASE_URL || 'https://pandamaster.vip:8034').trim();
  const agent = (process.env.PANDAMASTER_AGENT_NAME || '').trim();
  const secret = (process.env.PANDAMASTER_AGENT_PASSWORD || '').trim();
  const download =
    (process.env.PANDAMASTER_DOWNLOAD_URL || 'https://pandamaster.vip').trim();

  const patch = { 'apiConfig.provider': 'pandamaster' };
  if (base) patch['apiConfig.baseUrl'] = base.replace(/\/$/, '');
  if (agent) patch['apiConfig.agentId'] = agent;
  if (secret) patch['apiConfig.apiSecret'] = secret;
  if (download) patch.downloadUrl = download;
  if (base && agent && secret) {
    patch['apiConfig.isConnected'] = true;
    patch.enabled = true;
  }

  if (Object.keys(patch).length) {
    await Game.updateOne({ slug: 'panda-master' }, { $set: patch });
  }
}

/** Upsert Milky Way (MW Terminal API v1.2.3) — port :8033, separate from FK/PM. */
async function ensureMilkyWayGameConfig() {
  if (!useMongo) return;

  const seed = SEED_GAMES.find((g) => g.slug === 'milky-way');
  if (!seed) return;

  await Game.updateOne({ slug: 'milky-way' }, { $setOnInsert: seed }, { upsert: true });

  const base = (process.env.MILKYWAY_BASE_URL || 'https://milkywayapp.xyz:8033').trim();
  const agent = (process.env.MILKYWAY_AGENT_NAME || '').trim();
  const secret = (process.env.MILKYWAY_AGENT_PASSWORD || '').trim();
  const download = (process.env.MILKYWAY_DOWNLOAD_URL || 'https://milkywayapp.xyz').trim();

  const patch = { 'apiConfig.provider': 'milkyway' };
  if (base) patch['apiConfig.baseUrl'] = base.replace(/\/$/, '');
  if (agent) patch['apiConfig.agentId'] = agent;
  if (secret) patch['apiConfig.apiSecret'] = secret;
  if (download) patch.downloadUrl = download;
  if (base && agent && secret) {
    patch['apiConfig.isConnected'] = true;
    patch.enabled = true;
  }

  if (Object.keys(patch).length) {
    await Game.updateOne({ slug: 'milky-way' }, { $set: patch });
  }
}

/** One-time style migration: old CashTap slug/names → TapTapUp (runs safely on every boot). */
async function migrateLegacyCashTapGateways() {
  if (!useMongo) return;

  await PaymentGateway.updateMany(
    { 'apiConfig.provider': { $regex: /^cashtap$/i } },
    { $set: { 'apiConfig.provider': 'taptapup' } }
  );

  const cashtapRow = await PaymentGateway.findOne({ slug: 'cashtap' });
  if (cashtapRow) {
    const cashappSeed = SEED_GATEWAYS.find((g) => g.slug === 'cashapp');
    const hasCashapp = await PaymentGateway.findOne({ slug: 'cashapp' });
    if (hasCashapp) {
      await PaymentGateway.deleteOne({ _id: cashtapRow._id });
    } else if (cashappSeed) {
      await PaymentGateway.updateOne(
        { _id: cashtapRow._id },
        {
          $set: {
            slug: 'cashapp',
            name: cashappSeed.name,
            handle: cashappSeed.handle,
            badge: cashappSeed.badge,
            apiConfig: { ...cashtapRow.apiConfig, provider: 'taptapup', isConnected: true },
          },
        }
      );
    }
  }

  const stale = await PaymentGateway.find({
    $or: [{ name: /cashtap/i }, { handle: /cashtap/i }],
  }).lean();

  for (const gw of stale) {
    const seed = SEED_GATEWAYS.find((s) => s.slug === gw.slug);
    if (seed) {
      await PaymentGateway.updateOne(
        { _id: gw._id },
        { $set: { name: seed.name, handle: seed.handle } }
      );
    } else {
      await PaymentGateway.updateOne(
        { _id: gw._id },
        {
          $set: {
            name: String(gw.name || '').replace(/cashtap/gi, 'TapTapUp'),
            handle: String(gw.handle || '').replace(/cashtap/gi, 'TapTapUp'),
          },
        }
      );
    }
  }
}

function envTapTapUpProduct(name, sandboxDefault, liveDefault) {
  const raw = process.env[name];
  if (raw === '' || raw === '0') return 0;
  if (raw != null && String(raw).trim() !== '') return Number(raw);
  const sandbox = String(process.env.TAPTAPUP_API_BASE || '').includes('taptapup.xyz');
  return Number(sandbox ? sandboxDefault : liveDefault);
}

function taptapUpProductFieldsForSlug(slug) {
  const sandbox = String(process.env.TAPTAPUP_API_BASE || '').includes('taptapup.xyz');
  const cashapp = envTapTapUpProduct('TAPTAPUP_PRODUCT_CASHAPP', 351867, 0);
  const card = envTapTapUpProduct('TAPTAPUP_PRODUCT_CARD', 351844, 0);
  let credit = envTapTapUpProduct('TAPTAPUP_PRODUCT_CREDIT', 351844, 0);
  if (sandbox && !process.env.TAPTAPUP_PRODUCT_CREDIT) credit = card;
  const paypal = envTapTapUpProduct('TAPTAPUP_PRODUCT_PAYPAL', 378917, 0);
  let chime = envTapTapUpProduct('TAPTAPUP_PRODUCT_CHIME', 346720, 346728);
  if (sandbox && chime === 346728) chime = 346720;
  const btc = envTapTapUpProduct('TAPTAPUP_PRODUCT_BTC', 351854, 0);
  const map = {
    cashapp: { taptapupProductId: cashapp, taptapupPaymentProvider: '' },
    applepay: { taptapupProductId: card, taptapupPaymentProvider: 'applepay' },
    googlepay: { taptapupProductId: card, taptapupPaymentProvider: 'googlepay' },
    credit: { taptapupProductId: credit, taptapupPaymentProvider: '' },
    paypal: { taptapupProductId: paypal, taptapupPaymentProvider: '' },
    'chime-instant': { taptapupProductId: chime, taptapupPaymentProvider: '' },
    wallet: { taptapupProductId: btc, taptapupPaymentProvider: '' },
  };
  return map[String(slug || '').toLowerCase()] || null;
}

async function syncTapTapUpGatewayProducts() {
  if (!useMongo) return;
  const slugs = ['cashapp', 'applepay', 'googlepay', 'credit', 'paypal', 'chime-instant', 'wallet'];
  for (const slug of slugs) {
    const fields = taptapUpProductFieldsForSlug(slug);
    if (!fields) continue;
    const productId = Number(fields.taptapupProductId || 0);
    const enabled = productId > 0;
    await PaymentGateway.updateOne(
      { slug },
      {
        $set: {
          enabled,
          supportsDeposit: enabled,
          'apiConfig.provider': 'taptapup',
          'apiConfig.isConnected': enabled,
          'apiConfig.taptapupProductId': productId,
          'apiConfig.taptapupPaymentProvider': fields.taptapupPaymentProvider,
        },
      }
    );
  }
  const sandbox =
    String(process.env.TAPTAPUP_SANDBOX_MODE || '').toLowerCase() === 'true' ||
    String(process.env.TAPTAPUP_API_BASE || '').includes('taptapup.xyz');
  if (sandbox) {
    await PaymentGateway.updateOne({ slug: 'paypal' }, { $set: { enabled: false } });
  }
}

/** Ensure each TapTapUp product has its own gateway row; hide legacy bundled methods. */
async function ensureIndividualTapTapUpGateways() {
  if (!useMongo) return;

  for (const seed of SEED_GATEWAYS) {
    await PaymentGateway.updateOne({ slug: seed.slug }, { $setOnInsert: seed }, { upsert: true });
  }

  await PaymentGateway.updateMany(
    { slug: { $in: ['taptapup', 'coinbase'] } },
    { $set: { supportsDeposit: false, enabled: false } }
  );

  await syncTapTapUpGatewayProducts();

  const chimeRow = await PaymentGateway.findOne({ slug: 'chime' }).lean();
  if (chimeRow && String(chimeRow.apiConfig?.provider || '').toLowerCase() === 'taptapup') {
    const manualSeed = SEED_GATEWAYS.find((g) => g.slug === 'chime');
    await PaymentGateway.updateOne(
      { slug: 'chime' },
      {
        $set: {
          name: manualSeed?.name || 'Chime (Manual)',
          handle: manualSeed?.handle || chimeRow.handle,
          'apiConfig.provider': 'manual',
          'apiConfig.isConnected': false,
        },
      }
    );
  }
}

export const db = {
  // USERS
  async findUserByContact(contact) {
    const clean = contact.toLowerCase().trim();
    if (useMongo) return User.findOne({ contact: clean }).lean();
    return localState.users.find((u) => u.contact === clean) || null;
  },
  async findUserById(id) {
    if (useMongo) {
      if (!mongoose.Types.ObjectId.isValid(String(id || ''))) return null;
      return User.findById(id).lean();
    }
    return localState.users.find((u) => String(u._id) === String(id) || u.playerCode === id) || null;
  },
  async findUserByPlayerCode(playerCode) {
    const clean = String(playerCode || '').trim().toUpperCase();
    if (!clean) return null;
    if (useMongo) return User.findOne({ playerCode: clean }).lean();
    return localState.users.find((u) => String(u.playerCode || '').toUpperCase() === clean) || null;
  },
  async countUsersReferredBy(playerCode) {
    const clean = String(playerCode || '').trim().toUpperCase();
    if (!clean) return 0;
    if (useMongo) return User.countDocuments({ referredBy: clean });
    return localState.users.filter((u) => String(u.referredBy || '').toUpperCase() === clean).length;
  },
  async listPlayers() {
    if (useMongo) return User.find({ role: 'player' }).sort({ updatedAt: -1 }).lean();
    return localState.users.filter((u) => u.role === 'player');
  },
  async listAdmins() {
    if (useMongo) return User.find({ role: 'admin' }).lean();
    return localState.users.filter((u) => u.role === 'admin');
  },
  async createUser(doc) {
    if (useMongo) {
      const created = await User.create(doc);
      return created.toObject();
    }
    const created = {
      _id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      completedDepositsCount: 0,
      lastDepositAmount: 0,
      lastBonusAmount: 0,
      lastTotalLoad: 0,
      referredBy: '',
      referralRewarded: false,
      referralCount: 0,
      referralBonusEarned: 0,
      pushSubscriptions: [],
      fcmTokens: [],
      createdAt: new Date().toISOString(),
      ...doc,
    };
    localState.users.unshift(created);
    saveLocal();
    return created;
  },
  async claimWelcomeOnce(userId) {
    if (useMongo) {
      return User.findOneAndUpdate(
        {
          _id: userId,
          welcomeBonusClaimed: { $ne: true },
          completedDepositsCount: { $lte: 0 },
        },
        { $set: { welcomeBonusClaimed: true } },
        { new: true }
      ).lean();
    }
    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u || u.welcomeBonusClaimed || Number(u.completedDepositsCount || 0) > 0) return null;
    u.welcomeBonusClaimed = true;
    saveLocal();
    return u;
  },
  async releaseWelcomeBonus(userId) {
    if (useMongo) {
      return User.findOneAndUpdate(
        { _id: userId, completedDepositsCount: { $lte: 0 } },
        { $set: { welcomeBonusClaimed: false } },
        { new: true }
      ).lean();
    }
    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u || Number(u.completedDepositsCount || 0) > 0) return null;
    u.welcomeBonusClaimed = false;
    saveLocal();
    return u;
  },
  async claimReferralOnce(userId) {
    if (useMongo) {
      return User.findOneAndUpdate(
        { _id: userId, referralRewarded: { $ne: true } },
        { $set: { referralRewarded: true } },
        { new: true }
      ).lean();
    }
    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u || u.referralRewarded) return null;
    u.referralRewarded = true;
    saveLocal();
    return u;
  },
  async addReferralEarning(userId, amount) {
    const bonus = Number(Number(amount || 0).toFixed(2));
    if (useMongo) {
      return User.findByIdAndUpdate(
        userId,
        { $inc: { referralCount: 1, referralBonusEarned: bonus, walletBalance: bonus } },
        { new: true }
      ).lean();
    }
    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u) return null;
    u.referralCount = Number(u.referralCount || 0) + 1;
    u.referralBonusEarned = Number((Number(u.referralBonusEarned || 0) + bonus).toFixed(2));
    u.walletBalance = Number((Number(u.walletBalance || 0) + bonus).toFixed(2));
    saveLocal();
    return u;
  },
  async updateUser(userId, updates) {
    if (useMongo) {
      return User.findByIdAndUpdate(userId, { $set: updates }, { new: true }).lean();
    }
    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u) return null;
    Object.assign(u, updates);
    saveLocal();
    return u;
  },
  async updatePasswordByContact(contact, passwordHash) {
    const clean = contact.toLowerCase().trim();
    if (useMongo) {
      return User.findOneAndUpdate(
        { contact: clean },
        { $set: { passwordHash }, $inc: { tokenVersion: 1 } },
        { new: true }
      ).lean();
    }
    const u = localState.users.find((x) => x.contact === clean);
    if (!u) return null;
    u.passwordHash = passwordHash;
    u.tokenVersion = Number(u.tokenVersion || 0) + 1;
    saveLocal();
    return u;
  },

  // PLATFORM BONUS & WITHDRAWAL SETTINGS
  async getSettings() {
    if (useMongo) {
      const doc = await Setting.findOne({ key: 'platform_settings' }).lean();
      return { ...DEFAULT_SETTINGS, ...(doc?.value || {}) };
    }
    return { ...DEFAULT_SETTINGS, ...(localState.settings || {}) };
  },
  async updateSettings(patch) {
    if (useMongo) {
      const current = await this.getSettings();
      const next = { ...current, ...patch };
      await Setting.findOneAndUpdate(
        { key: 'platform_settings' },
        { $set: { value: next } },
        { upsert: true, new: true }
      );
      return next;
    }
    localState.settings = {
      ...DEFAULT_SETTINGS,
      ...(localState.settings || {}),
      ...patch,
    };
    saveLocal();
    return localState.settings;
  },

  // EMAIL OTP STORE (10-MIN EXPIRY) — MongoDB only
  async saveOtp(email, purpose, code) {
    if (!useMongo) throw new Error('MongoDB is required.');
    const key = `${email.toLowerCase().trim()}:${purpose}`;
    await Otp.findOneAndUpdate(
      { key },
      { code: String(code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
      { upsert: true }
    );
  },
  async verifyOtp(email, purpose, code) {
    if (!useMongo) throw new Error('MongoDB is required.');
    const key = `${email.toLowerCase().trim()}:${purpose}`;
    const entry = await Otp.findOne({ key }).lean();
    if (!entry) return false;
    if (Date.now() > new Date(entry.expiresAt).getTime()) {
      await Otp.deleteOne({ key });
      return false;
    }
    if (String(entry.code) !== String(code).trim()) return false;
    await Otp.deleteOne({ key });
    return true;
  },
  /** Same phone/browser token must belong to only one account (prevents broadcast to prior logins). */
  async detachPushEndpointsFromOtherUsers(userId, { fcmToken, endpoint } = {}) {
    const uid = String(userId);
    if (useMongo) {
      if (fcmToken) {
        await User.updateMany(
          { _id: { $ne: uid }, fcmTokens: fcmToken },
          { $pull: { fcmTokens: fcmToken } }
        );
      }
      if (endpoint) {
        await User.updateMany(
          { _id: { $ne: uid }, 'pushSubscriptions.endpoint': endpoint },
          { $pull: { pushSubscriptions: { endpoint } } }
        );
      }
      return;
    }
    for (const u of localState.users) {
      if (String(u._id) === uid) continue;
      if (fcmToken && u.fcmTokens?.length) {
        u.fcmTokens = u.fcmTokens.filter((t) => t !== fcmToken);
      }
      if (endpoint && u.pushSubscriptions?.length) {
        u.pushSubscriptions = u.pushSubscriptions.filter((s) => s.endpoint !== endpoint);
      }
    }
    saveLocal();
  },

  async removePushEndpoints(userId, { fcmToken, endpoint, fcmTokens, endpoints } = {}) {
    const uid = String(userId);
    const tokens = [...(fcmTokens || []), ...(fcmToken ? [fcmToken] : [])].filter(Boolean);
    const eps = [...(endpoints || []), ...(endpoint ? [endpoint] : [])].filter(Boolean);
    if (!tokens.length && !eps.length) return null;

    if (useMongo) {
      const update = { $pull: {} };
      if (tokens.length) update.$pull.fcmTokens = { $in: tokens };
      if (eps.length) update.$pull.pushSubscriptions = { endpoint: { $in: eps } };
      if (!Object.keys(update.$pull).length) return null;
      return User.findByIdAndUpdate(uid, update, { new: true }).lean();
    }
    const u = localState.users.find((x) => String(x._id) === uid);
    if (!u) return null;
    if (tokens.length && u.fcmTokens?.length) {
      u.fcmTokens = u.fcmTokens.filter((t) => !tokens.includes(t));
    }
    if (eps.length && u.pushSubscriptions?.length) {
      u.pushSubscriptions = u.pushSubscriptions.filter((s) => !eps.includes(s.endpoint));
    }
    saveLocal();
    return u;
  },

  async clearPushForUser(userId) {
    const uid = String(userId);
    if (useMongo) {
      return User.findByIdAndUpdate(
        uid,
        { $set: { fcmTokens: [], pushSubscriptions: [] } },
        { new: true }
      ).lean();
    }
    const u = localState.users.find((x) => String(x._id) === uid);
    if (!u) return null;
    u.fcmTokens = [];
    u.pushSubscriptions = [];
    saveLocal();
    return u;
  },

  async addPushSubscription(userId, subscription, fcmToken) {
    const endpoint = subscription?.endpoint;
    await db.detachPushEndpointsFromOtherUsers(userId, { fcmToken, endpoint });

    if (useMongo) {
      const update = {};
      if (subscription?.endpoint) {
        update.$addToSet = { ...(update.$addToSet || {}), pushSubscriptions: subscription };
      }
      if (fcmToken) {
        update.$addToSet = { ...(update.$addToSet || {}), fcmTokens: fcmToken };
      }
      return User.findByIdAndUpdate(userId, update, { new: true }).lean();
    }
    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u) return null;
    if (subscription?.endpoint) {
      u.pushSubscriptions = u.pushSubscriptions || [];
      if (!u.pushSubscriptions.some((s) => s.endpoint === subscription.endpoint)) {
        u.pushSubscriptions.push(subscription);
      }
    }
    if (fcmToken) {
      u.fcmTokens = u.fcmTokens || [];
      if (!u.fcmTokens.includes(fcmToken)) u.fcmTokens.push(fcmToken);
    }
    saveLocal();
    return u;
  },

  // MESSAGES
  async listMessagesByUser(userId) {
    if (useMongo) return Message.find({ userId: String(userId) }).sort({ createdAt: 1 }).lean();
    return localState.messages.filter((m) => String(m.userId) === String(userId));
  },
  async createMessage(doc) {
    if (useMongo) {
      const created = await Message.create(doc);
      return created.toObject();
    }
    const created = {
      _id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      edited: false,
      deletedForEveryone: false,
      ...doc,
    };
    localState.messages.push(created);
    saveLocal();
    return created;
  },
  async findMessageById(id) {
    if (useMongo) return Message.findById(id).lean();
    return localState.messages.find((m) => String(m._id) === String(id)) || null;
  },
  async updateMessage(id, updates) {
    if (useMongo) {
      return Message.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
    }
    const idx = localState.messages.findIndex((m) => String(m._id) === String(id));
    if (idx < 0) return null;
    localState.messages[idx] = { ...localState.messages[idx], ...updates };
    saveLocal();
    return localState.messages[idx];
  },
  async deleteMessagesByUser(userId) {
    if (!useMongo) throw new Error('MongoDB is required.');
    const result = await Message.deleteMany({ userId: String(userId) });
    return result.deletedCount || 0;
  },

  // TICKETS
  async listTickets(userId) {
    if (useMongo) {
      const filter = userId ? { userId: String(userId) } : {};
      return Ticket.find(filter).sort({ createdAt: -1 }).lean();
    }
    return userId
      ? localState.tickets.filter((t) => String(t.userId) === String(userId))
      : localState.tickets;
  },
  async findTicketById(ticketId) {
    if (useMongo) return Ticket.findOne({ ticketId }).lean();
    return localState.tickets.find((t) => t.ticketId === ticketId) || null;
  },
  async findTicketByExternalRef(externalRef) {
    if (useMongo) return Ticket.findOne({ externalRef }).lean();
    return localState.tickets.find((t) => t.externalRef === externalRef) || null;
  },
  async createTicket(doc) {
    if (useMongo) {
      const created = await Ticket.create(doc);
      return created.toObject();
    }
    const created = {
      _id: `t_${Date.now()}`,
      createdAt: new Date().toISOString(),
      ...doc,
    };
    localState.tickets.unshift(created);
    saveLocal();
    return created;
  },
  async updateTicketStatus(ticketId, status, adminNote = '', extraFields = {}) {
    if (useMongo) {
      return Ticket.findOneAndUpdate(
        { ticketId },
        { status, adminNote, ...extraFields },
        { new: true }
      ).lean();
    }
    const t = localState.tickets.find((x) => x.ticketId === ticketId);
    if (!t) return null;
    t.status = status;
    if (adminNote) t.adminNote = adminNote;
    Object.assign(t, extraFields);
    saveLocal();
    return t;
  },

  // WEBHOOK EVENT DEDUPLICATION — MongoDB only
  async hasProcessedEvent(eventId) {
    if (!useMongo) throw new Error('MongoDB is required.');
    const found = await ProcessedEvent.findOne({ eventId: String(eventId) }).lean();
    return Boolean(found);
  },
  async markEventProcessed(eventId) {
    if (!useMongo) throw new Error('MongoDB is required.');
    await ProcessedEvent.updateOne(
      { eventId: String(eventId) },
      { eventId: String(eventId) },
      { upsert: true }
    );
  },

  // GAMES (100% Dynamic — zero static seed games)
  async listGames() {
    if (useMongo) return Game.find().sort({ createdAt: 1 }).lean();
    return localState.games;
  },
  async findGameByNameOrSlug(nameOrSlug) {
    const raw = String(nameOrSlug || '').trim();
    if (!raw) return null;
    const q = raw.toLowerCase();
    const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (useMongo) {
      return Game.findOne({
        $or: [{ slug: q }, { name: new RegExp(`^${escaped}$`, 'i') }],
      }).lean();
    }
    return (
      localState.games.find(
        (g) => g.slug.toLowerCase() === q || g.name.toLowerCase().trim() === q
      ) || null
    );
  },
  async upsertGame(slug, data) {
    if (useMongo) {
      return Game.findOneAndUpdate(
        { slug },
        { $set: { slug, ...data } },
        { upsert: true, new: true }
      ).lean();
    }
    const idx = localState.games.findIndex((g) => g.slug === slug);
    if (idx >= 0) {
      localState.games[idx] = { ...localState.games[idx], ...data };
      saveLocal();
      return localState.games[idx];
    }
    const created = { _id: slug, slug, enabled: true, ...data };
    localState.games.push(created);
    saveLocal();
    return created;
  },
  async deleteGame(slug) {
    if (useMongo) {
      await Game.deleteOne({ slug });
      return true;
    }
    localState.games = localState.games.filter((g) => g.slug !== slug);
    saveLocal();
    return true;
  },

  // PAYMENT GATEWAYS
  async listGateways() {
    if (useMongo) return PaymentGateway.find().sort({ createdAt: 1 }).lean();
    return localState.gateways;
  },
  async findGatewayByNameOrSlug(nameOrSlug) {
    const q = (nameOrSlug || '').toLowerCase();
    const slugAliases =
      q === 'taptapup' || q === 'cashtap' ? ['taptapup', 'cashtap'] : [q];
    if (useMongo) {
      return PaymentGateway.findOne({
        $or: [
          ...slugAliases.map((slug) => ({ slug })),
          { name: new RegExp(`^${nameOrSlug}$`, 'i') },
        ],
      }).lean();
    }
    return (
      localState.gateways.find(
        (g) => g.slug.toLowerCase() === q || g.name.toLowerCase() === q
      ) || null
    );
  },
  async upsertGateway(slug, data) {
    if (useMongo) {
      return PaymentGateway.findOneAndUpdate(
        { slug },
        { $set: { slug, ...data } },
        { upsert: true, new: true }
      ).lean();
    }
    const idx = localState.gateways.findIndex((g) => g.slug === slug);
    if (idx >= 0) {
      localState.gateways[idx] = { ...localState.gateways[idx], ...data };
      saveLocal();
      return localState.gateways[idx];
    }
    const created = { _id: slug, slug, ...data };
    localState.gateways.push(created);
    saveLocal();
    return created;
  },
  async deleteGateway(slug) {
    if (useMongo) {
      const removed = await PaymentGateway.findOneAndDelete({ slug });
      return removed ? removed.toObject() : null;
    }
    const idx = localState.gateways.findIndex((g) => g.slug === slug);
    if (idx < 0) return null;
    const [removed] = localState.gateways.splice(idx, 1);
    saveLocal();
    return removed;
  },

  // DEVICE BLOCK & ACCOUNT SUSPENSION (WINNING HEAVEN STYLE)
  async findDeviceBlock({ deviceId, deviceFingerprint, ip }) {
    const dId = String(deviceId || '').trim();
    const dFp = String(deviceFingerprint || '').trim();
    const userIp = String(ip || '').trim();
    if (!dId && !dFp && !userIp) return null;

    if (useMongo) {
      const orConditions = [];
      if (dId) orConditions.push({ deviceId: dId });
      if (dFp) orConditions.push({ deviceFingerprint: dFp });
      if (userIp && userIp !== '127.0.0.1' && userIp !== '::1') orConditions.push({ ip: userIp });
      if (orConditions.length === 0) return null;
      return BlockedDevice.findOne({ $or: orConditions }).lean();
    }

    return (localState.blockedDevices || []).find((b) => {
      if (dId && b.deviceId === dId) return true;
      if (dFp && b.deviceFingerprint === dFp) return true;
      if (userIp && userIp !== '127.0.0.1' && b.ip === userIp) return true;
      return false;
    }) || null;
  },

  async isDeviceBlocked({ deviceId, deviceFingerprint, ip }) {
    const dId = String(deviceId || '').trim();
    const dFp = String(deviceFingerprint || '').trim();
    const userIp = String(ip || '').trim();
    const found = await this.findDeviceBlock({ deviceId, deviceFingerprint, ip });
    return Boolean(found);
  },

  async blockDevice({ deviceId, deviceFingerprint, ip, reason = 'Administrative block' }) {
    const doc = {
      deviceId: String(deviceId || '').trim(),
      deviceFingerprint: String(deviceFingerprint || '').trim(),
      ip: String(ip || '').trim(),
      reason,
      createdAt: new Date().toISOString(),
    };

    if (useMongo) {
      await BlockedDevice.create(doc);
    } else {
      localState.blockedDevices = localState.blockedDevices || [];
      localState.blockedDevices.push(doc);
      saveLocal();
    }
    return doc;
  },

  async unblockDevice({ deviceId, deviceFingerprint, ip }) {
    const dId = String(deviceId || '').trim();
    const dFp = String(deviceFingerprint || '').trim();
    const userIp = String(ip || '').trim();

    if (useMongo) {
      const conds = [];
      if (dId) conds.push({ deviceId: dId });
      if (dFp) conds.push({ deviceFingerprint: dFp });
      if (userIp) conds.push({ ip: userIp });
      if (conds.length > 0) {
        await BlockedDevice.deleteMany({ $or: conds });
      }
    } else {
      localState.blockedDevices = (localState.blockedDevices || []).filter((b) => {
        if (dId && b.deviceId === dId) return false;
        if (dFp && b.deviceFingerprint === dFp) return false;
        if (userIp && b.ip === userIp) return false;
        return true;
      });
      saveLocal();
    }
    return true;
  },

  async toggleUserSuspension(userId, newStatus, reason = '') {
    if (useMongo) {
      const u = await User.findById(userId);
      if (!u) return null;
      const status = newStatus || (u.status === 'suspended' ? 'active' : 'suspended');
      u.status = status;
      if (status === 'suspended') {
        u.isDeviceBlocked = true;
        u.deviceBlockReason = reason || 'Suspended by Administrator';
        if (u.deviceId || u.deviceFingerprint || u.registrationIp) {
          await this.blockDevice({
            deviceId: u.deviceId,
            deviceFingerprint: u.deviceFingerprint,
            ip: u.registrationIp,
            reason: u.deviceBlockReason,
          });
        }
      } else {
        u.isDeviceBlocked = false;
        u.deviceBlockReason = '';
        if (u.deviceId || u.deviceFingerprint || u.registrationIp) {
          await this.unblockDevice({
            deviceId: u.deviceId,
            deviceFingerprint: u.deviceFingerprint,
            ip: u.registrationIp,
          });
        }
      }
      await u.save();
      return u.toObject();
    }

    const u = localState.users.find((x) => String(x._id) === String(userId));
    if (!u) return null;
    const status = newStatus || (u.status === 'suspended' ? 'active' : 'suspended');
    u.status = status;
    if (status === 'suspended') {
      u.isDeviceBlocked = true;
      u.deviceBlockReason = reason || 'Suspended by Administrator';
      if (u.deviceId || u.deviceFingerprint || u.registrationIp) {
        await this.blockDevice({
          deviceId: u.deviceId,
          deviceFingerprint: u.deviceFingerprint,
          ip: u.registrationIp,
          reason: u.deviceBlockReason,
        });
      }
    } else {
      u.isDeviceBlocked = false;
      u.deviceBlockReason = '';
      if (u.deviceId || u.deviceFingerprint || u.registrationIp) {
        await this.unblockDevice({
          deviceId: u.deviceId,
          deviceFingerprint: u.deviceFingerprint,
          ip: u.registrationIp,
        });
      }
    }
    saveLocal();
    return u;
  },

  async toggleMessageReaction(messageId, emoji, userContact) {
    const voter = String(userContact || '').toLowerCase().trim();
    if (!voter || !emoji) return null;

    if (useMongo) {
      const msg = await Message.findById(messageId);
      if (!msg) return null;
      const reactions = msg.reactions || new Map();
      const currentList = reactions.get(emoji) || [];
      const hasVoted = currentList.includes(voter);
      let updated;
      if (hasVoted) {
        updated = currentList.filter((v) => v !== voter);
      } else {
        updated = [...currentList, voter];
      }

      if (updated.length > 0) {
        reactions.set(emoji, updated);
      } else {
        reactions.delete(emoji);
      }
      msg.reactions = reactions;
      msg.markModified('reactions');
      await msg.save();
      return msg.toObject();
    }

    const m = localState.messages.find((x) => String(x._id) === String(messageId));
    if (!m) return null;
    m.reactions = m.reactions || {};
    const currentList = m.reactions[emoji] || [];
    const hasVoted = currentList.includes(voter);
    if (hasVoted) {
      m.reactions[emoji] = currentList.filter((v) => v !== voter);
      if (m.reactions[emoji].length === 0) delete m.reactions[emoji];
    } else {
      m.reactions[emoji] = [...currentList, voter];
    }
    saveLocal();
    return m;
  },
};
