import jwt from 'jsonwebtoken';
import { db } from '../db/store.js';

const isProd = process.env.NODE_ENV === 'production';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET || '';
  if (isProd) {
    if (!secret || secret.length < 32 || /^change_me/i.test(secret)) {
      throw new Error(
        'JWT_SECRET must be a strong random string (32+ chars) in production. Set it in server/.env.'
      );
    }
    return secret;
  }
  return secret || 'gamestrike_dev_only_secret';
}

export function adminUiPath() {
  const slug = String(process.env.ADMIN_UI_SLUG || 'admin').replace(/[^a-z0-9-]/gi, '') || 'admin';
  return `/#/${slug}`;
}

export function signToken(user) {
  const ttl = process.env.AUTH_TOKEN_TTL || '30d';
  return jwt.sign(
    {
      id: String(user._id),
      role: user.role,
      playerCode: user.playerCode,
      tv: Number(user.tokenVersion || 0),
    },
    getJwtSecret(),
    { expiresIn: ttl }
  );
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }

  req.auth = payload;
  const userId = payload.id;
  if (!userId) return res.status(401).json({ error: 'Invalid token' });

  let u = null;
  try {
    u = await db.findUserById(userId);
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  if (!u) return res.status(401).json({ error: 'Invalid token' });

  if (Number(u.tokenVersion || 0) !== Number(payload.tv ?? 0)) {
    return res.status(401).json({ error: 'Session expired. Sign in again.' });
  }

  if (payload.role !== 'admin' && (u.status === 'suspended' || u.isDeviceBlocked)) {
    return res.status(403).json({
      error: 'Your account has been suspended. Please contact customer support.',
    });
  }

  next();
}

export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.auth.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    db.findUserById(req.auth.id)
      .then((u) => {
        if (!u || String(u.role || '') !== 'admin') {
          return res.status(403).json({ error: 'Admin access required' });
        }
        next();
      })
      .catch((err) => res.status(500).json({ error: err.message }));
  });
}

export function ticketOwnedByUser(ticket, userId) {
  return Boolean(ticket && String(ticket.userId) === String(userId));
}

export async function playerOwnsGameLogin(userId, gameName, loginIdOrUserId) {
  const login = String(loginIdOrUserId || '').trim();
  if (!login) return false;
  const gameKey = String(gameName || '').trim().toLowerCase();
  const tickets = await db.listTickets(userId);
  return tickets.some(
    (t) =>
      t.type === 'game-id' &&
      t.status === 'Completed' &&
      String(t.game || '')
        .trim()
        .toLowerCase() === gameKey &&
      (String(t.gameUser || '').trim() === login ||
        String(t.externalRef || '').trim() === login)
  );
}

const PLAYER_AGENT_MESSAGE_NAMES = new Set([
  'GameStrike Concierge',
  'GameStrike Cashier',
  'GameStrike Accounts Desk',
  'GameStrike Live Support',
  'GameStrike Rewards',
]);

export function canPlayerPostAgentMessage(body = {}) {
  const name = String(body.agentName || 'GameStrike Concierge');
  if (!PLAYER_AGENT_MESSAGE_NAMES.has(name)) return false;
  if (body.card === 'ticket-receipt') return false;
  return true;
}