import { db } from '../db/store.js';

const TTL_MS = 45_000;
let snapshot = null;
let expiresAt = 0;
let inflight = null;

async function loadSnapshot() {
  const [settings, games, gateways] = await Promise.all([
    db.getSettings(),
    db.listGames(),
    db.listGateways(),
  ]);
  return { settings, games, gateways, loadedAt: Date.now() };
}

/** Shared games/settings/gateways — avoids 3 Mongo round-trips on every chat message. */
export async function getCatalogSnapshot() {
  const now = Date.now();
  if (snapshot && now < expiresAt) return snapshot;
  if (inflight) return inflight;
  inflight = loadSnapshot()
    .then((data) => {
      snapshot = data;
      expiresAt = Date.now() + TTL_MS;
      inflight = null;
      return snapshot;
    })
    .catch((err) => {
      inflight = null;
      throw err;
    });
  return inflight;
}

export function invalidateCatalogCache() {
  snapshot = null;
  expiresAt = 0;
}