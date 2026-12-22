export function flagCdnUrl(code: string | undefined, size = 20): string {
  const raw = String(code || '')
    .trim()
    .toLowerCase();
  const cc = raw === 'usa' ? 'us' : raw;
  if (!/^[a-z]{2}$/.test(cc)) return '';
  const w = Math.max(16, Number(size) || 20);
  const h = Math.round(w * 0.75);
  return `https://flagcdn.com/${w}x${h}/${cc}.png`;
}