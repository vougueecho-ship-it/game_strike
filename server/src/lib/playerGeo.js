import geoip from 'geoip-lite';

function normalizeIp(raw) {
  const ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  return ip;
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

export function effectivePlayerIp(user) {
  if (!user) return '';
  return normalizeIp(user.lastLoginIp || user.registrationIp || '');
}

export function lookupGeoFromIp(ip) {
  const clean = normalizeIp(ip);
  if (!clean || clean === '127.0.0.1' || clean === '::1') {
    return { countryCode: '', countryName: '' };
  }
  const hit = geoip.lookup(clean);
  const code = String(hit?.country || '').toUpperCase();
  return {
    countryCode: code,
    countryName: code ? countryLabel(code) : '',
  };
}

export function resolvePlayerLoginGeo(user) {
  const storedCode = String(user?.lastLoginCountry || user?.registrationCountry || '').trim().toUpperCase();
  const storedName = String(user?.lastLoginCountryName || user?.registrationCountryName || '').trim();
  if (storedCode) {
    const norm = storedCode === 'USA' ? 'US' : storedCode;
    return {
      countryCode: norm,
      countryName: storedName || countryLabel(norm),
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
    if (!ip) continue;
    counts.set(ip, (counts.get(ip) || 0) + 1);
  }
  return counts;
}