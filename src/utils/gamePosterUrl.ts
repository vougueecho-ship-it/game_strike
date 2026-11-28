/** Normalize stored paths (legacy API path → same-origin /games URL nginx already serves). */
export function normalizeGamePosterPath(path?: string): string {
  const raw = String(path || '').trim();
  if (!raw || /^https?:\/\//i.test(raw)) return raw;
  const safe = raw.startsWith('/') ? raw : `/${raw}`;
  if (safe.startsWith('/api/static/games/')) return `/games/${safe.slice('/api/static/games/'.length)}`;
  return safe;
}

/** Same-origin poster paths; cache-bust after admin upload. */
export function gamePosterUrl(path?: string, bust?: number | string) {
  const raw = String(path || '').trim();
  if (!raw) return '';

  const v = bust ?? Date.now();
  if (/^https?:\/\//i.test(raw)) {
    const sep = raw.includes('?') ? '&' : '?';
    return `${raw}${sep}v=${v}`;
  }

  const safe = normalizeGamePosterPath(raw);
  const sep = safe.includes('?') ? '&' : '?';
  return `${safe}${sep}v=${v}`;
}