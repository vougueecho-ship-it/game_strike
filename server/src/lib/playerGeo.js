import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const requireGeoip = createRequire(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../../package.json')
);

let geoipLite = null;
let geoipLoadFailed = false;

function loadGeoIpLite() {
  if (geoipLite || geoipLoadFailed) return geoipLite;
  try {
    geoipLite = requireGeoip('geoip-lite');
  } catch {
    geoipLoadFailed = true;
    geoipLite = null;
  }
  return geoipLite;
}

function normalizeIp(raw) {
  const ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  if (ip.includes(',')) return ip.split(',')[0].trim();
  return ip;
}

export function isPrivateOrLocalIp(ip) {
  const s = normalizeIp(ip);
  if (!s) return true;
  if (s === '::1' || s.startsWith('127.') || s.startsWith('10.') || s.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(s)) return true;
  return false;
}

let regionNames = null;
function countryLabel(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) return '';
  try {
    regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' });
    return regionNames.of(c === 'USA' ? 'US' : c) || c;
  } catch {
    return c;
  }
}

function normalizeCountryCode(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c || c === 'XX' || c === 'T1') return '';
  if (c === 'USA') return 'US';
  return /^[A-Z]{2}$/.test(c) ? c : '';
}

/** Best-effort client IP (nginx / Cloudflare / Express behind proxy). */
export function clientIpFromRequest(req) {
  const headers = req?.headers || {};
  const names = ['cf-connecting-ip', 'true-client-ip', 'x-real-ip', 'x-forwarded-for'];
  for (const name of names) {
    const v = headers[name];
    if (v) {
      const ip = normalizeIp(v);
      if (ip) return ip;
    }
  }
  const fromExpress = normalizeIp(req?.ip || req?.socket?.remoteAddress || '');
  return fromExpress;
}

export function effectivePlayerIp(user) {
  if (!user) return '';
  const last = normalizeIp(user.lastLoginIp);
  const reg = normalizeIp(user.registrationIp);
  if (last && !isPrivateOrLocalIp(last)) return last;
  if (reg && !isPrivateOrLocalIp(reg)) return reg;
  return last || reg;
}

export function lookupGeoFromIp(ip) {
  const clean = normalizeIp(ip);
  if (!clean || isPrivateOrLocalIp(clean)) {
    return { countryCode: '', countryName: '' };
  }
  const lib = loadGeoIpLite();
  if (!lib) return { countryCode: '', countryName: '' };
  try {
    const hit = lib.lookup(clean);
    const code = normalizeCountryCode(hit?.country);
    return {
      countryCode: code,
      countryName: code ? countryLabel(code) : '',
    };
  } catch {
    return { countryCode: '', countryName: '' };
  }
}

export function resolvePlayerLoginGeo(user) {
  let storedCode = normalizeCountryCode(user?.lastLoginCountry || user?.registrationCountry);
  const storedName = String(user?.lastLoginCountryName || user?.registrationCountryName || '').trim();
  if (storedCode) {
    return {
      countryCode: storedCode,
      countryName: storedName || countryLabel(storedCode),
    };
  }
  const ip = effectivePlayerIp(user);
  if (!ip) return { countryCode: '', countryName: '' };
  return lookupGeoFromIp(ip);
}

export function geoPatchForIp(ip, { registration = false } = {}) {
  const geo = lookupGeoFromIp(ip);
  const clean = normalizeIp(ip);
  const patch = {
    lastLoginIp: clean,
    lastLoginCountry: geo.countryCode,
    lastLoginCountryName: geo.countryName,
    lastGeoAt: new Date(),
  };
  if (registration) {
    patch.registrationCountry = geo.countryCode;
    patch.registrationCountryName = geo.countryName;
  }
  return patch;
}

export function sharedIpCountsForUsers(users) {
  const counts = new Map();
  for (const u of users || []) {
    const ip = effectivePlayerIp(u);
    if (!ip || isPrivateOrLocalIp(ip)) continue;
    counts.set(ip, (counts.get(ip) || 0) + 1);
  }
  return counts;
}

export function geoBackfillPatchForUser(user) {
  const geo = resolvePlayerLoginGeo(user);
  if (!geo.countryCode) return null;
  const had = normalizeCountryCode(user?.lastLoginCountry || user?.registrationCountry);
  if (had) return null;
  const ip = effectivePlayerIp(user);
  return {
    lastLoginCountry: geo.countryCode,
    lastLoginCountryName: geo.countryName,
    registrationCountry: geo.countryCode,
    registrationCountryName: geo.countryName,
    ...(ip ? { lastLoginIp: ip } : {}),
    lastGeoAt: new Date(),
  };
}