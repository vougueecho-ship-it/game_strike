import { resolveApiBase } from '../services/api';

/** Map stored poster paths to the URL the browser should request. */
export function normalizeGamePosterPath(path?: string): string {
  const raw = String(path || '').trim();
  if (!raw || /^https?:\/\//i.test(raw)) return raw;
  const safe = raw.startsWith('/') ? raw : `/${raw}`;
  if (safe.startsWith('/api/static/games/')) return safe;
  if (safe.startsWith('/games/')) return `/api/static/games/${safe.slice('/games/'.length)}`;
  return safe;
}

/** Poster img src — dynamic uploads are served by the API, not the Vite/dist root. */
export function gamePosterUrl(path?: string, bust?: number | string) {
  const raw = String(path || '').trim();
  if (!raw) return '';

  const v = bust ?? Date.now();
  if (/^https?:\/\//i.test(raw)) {
    const sep = raw.includes('?') ? '&' : '?';
    return `${raw}${sep}v=${v}`;
  }

  const normalized = normalizeGamePosterPath(raw);
  const base = resolveApiBase().replace(/\/$/, '');
  const sep = normalized.includes('?') ? '&' : '?';
  return `${base}${normalized}${sep}v=${v}`;
}