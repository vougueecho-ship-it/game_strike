/** Same-origin poster paths need a cache-bust after admin upload. */
export function gamePosterUrl(path?: string, bust?: number | string) {
  const raw = String(path || '').trim();
  if (!raw) return '';
  const v = bust ?? Date.now();
  if (/^https?:\/\//i.test(raw)) {
    const sep = raw.includes('?') ? '&' : '?';
    return `${raw}${sep}v=${v}`;
  }
  const safe = raw.startsWith('/') ? raw : `/${raw}`;
  const sep = safe.includes('?') ? '&' : '?';
  return `${safe}${sep}v=${v}`;
}