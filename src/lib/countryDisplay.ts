export function flagCdnUrl(code: string | undefined, size = 20): string {
  const raw = String(code || '')
    .trim()
    .toLowerCase();
  const cc = raw === 'usa' ? 'us' : raw;
  if (!/^[a-z]{2}$/.test(cc)) return '';
  const h = Math.max(12, Math.round(size * 0.75));
  return `https://flagcdn.com/${cc}.png?width=${size}&height=${h}`;
}