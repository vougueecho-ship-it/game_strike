import crypto from 'crypto';
import { ipv4Fetch } from '../lib/ipv4Fetch.js';

function vpsWhitelistHint(label, baseUrl) {
  const ip = String(process.env.VPS_PUBLIC_IP || '2.25.218.82').trim();
  let host = 'API host';
  let port = '8034';
  try {
    const u = new URL(baseUrl);
    host = u.hostname;
    port = u.port || (u.protocol === 'https:' ? '443' : '80');
  } catch {
    // keep defaults
  }
  return `Ask ${label} support to whitelist your server IPv4 (${ip}) for outbound HTTPS to ${host} port ${port}. Until then connections may time out (not a wrong password).`;
}

/**
 * Terminal .ashx game APIs (separate vendors, same wire protocol):
 * - Fire Kirin FK Game API 260828 → firekirin.xyz:8034
 * - Panda Master PM Game API v1.0 → pandamaster.vip:8034
 * POST /ws/service.ashx?action=… Sign: md5((agentName + time + agentKey).toLowerCase())
 */

/** Terminal API family — FK / Milkyway / Panda Master / Orion Stars (/ws/service.ashx). */
export const TERMINAL_ASHX_PRESETS = {
  firekirin: { label: 'Fire Kirin', baseUrl: 'https://firekirin.xyz:8034' },
  'fire-kirin': { label: 'Fire Kirin', baseUrl: 'https://firekirin.xyz:8034' },
  milkyway: { label: 'Milky Way', baseUrl: 'https://milkywayapp.xyz:8033' },
  'milky-way': { label: 'Milky Way', baseUrl: 'https://milkywayapp.xyz:8033' },
  pandamaster: { label: 'Panda Master', baseUrl: 'https://pandamaster.vip:8034' },
  'panda-master': { label: 'Panda Master', baseUrl: 'https://pandamaster.vip:8034' },
  orionstars: { label: 'Orion Stars', baseUrl: 'https://orionstars.vip:8033' },
  'orion-star': { label: 'Orion Stars', baseUrl: 'https://orionstars.vip:8033' },
};

const TERMINAL_ENV_PREFIX = {
  firekirin: 'FIREKIRIN',
  pandamaster: 'PANDAMASTER',
  milkyway: 'MILKYWAY',
  orionstars: 'ORIONSTARS',
};

export function detectTerminalVendor(apiConfig = {}) {
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  const base = String(apiConfig.baseUrl || '').toLowerCase();
  if (['firekirin', 'fire-kirin'].includes(provider) || base.includes('firekirin')) return 'firekirin';
  if (['pandamaster', 'panda-master'].includes(provider) || base.includes('pandamaster')) {
    return 'pandamaster';
  }
  if (['milkyway', 'milky-way'].includes(provider) || base.includes('milkywayapp')) return 'milkyway';
  if (['orionstars', 'orion-star'].includes(provider) || base.includes('orionstars')) {
    return 'orionstars';
  }
  return '';
}

function resolveTerminalPreset(apiConfig = {}) {
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  if (TERMINAL_ASHX_PRESETS[provider]) return TERMINAL_ASHX_PRESETS[provider];
  const vendor = detectTerminalVendor(apiConfig);
  if (vendor === 'firekirin') return TERMINAL_ASHX_PRESETS.firekirin;
  if (vendor === 'pandamaster') return TERMINAL_ASHX_PRESETS.pandamaster;
  if (vendor === 'milkyway') return TERMINAL_ASHX_PRESETS.milkyway;
  if (vendor === 'orionstars') return TERMINAL_ASHX_PRESETS.orionstars;
  const base = String(apiConfig.baseUrl || '').toLowerCase();
  if (base.includes('milkywayapp')) return TERMINAL_ASHX_PRESETS.milkyway;
  if (base.includes('pandamaster')) return TERMINAL_ASHX_PRESETS.pandamaster;
  if (base.includes('orionstars')) return TERMINAL_ASHX_PRESETS.orionstars;
  if (base.includes('firekirin')) return TERMINAL_ASHX_PRESETS.firekirin;
  return { label: 'Terminal Game API', baseUrl: '' };
}

// Cache dynamic agentKey per (baseUrl + agentName)
const sessionCache = new Map();
const lastTimestampUsed = new Map();

function md5(str) {
  return crypto.createHash('md5').update(String(str)).digest('hex').toLowerCase();
}

/** Doc examples use 10-digit Unix seconds; MW hosts may want ms — we retry both on 201. */
function nextTimestamp(apiConfig = {}, useMilliseconds = false) {
  const vendor = detectTerminalVendor(apiConfig);
  const scope = `${vendor || 'term'}:${String(apiConfig.baseUrl || '').replace(/\/$/, '')}:${useMilliseconds ? 'ms' : 's'}`;
  let ts = useMilliseconds ? Date.now() : Math.floor(Date.now() / 1000);
  const prev = Number(lastTimestampUsed.get(scope) || 0);
  if (ts <= prev) ts = prev + 1;
  lastTimestampUsed.set(scope, ts);
  return ts;
}

function clearTerminalSessionCache(apiConfig = {}) {
  try {
    const { baseUrl, agentName, agentPassword } = resolveFireKirinConfig(apiConfig);
    sessionCache.delete(`${baseUrl}::${agentName}::${md5(agentPassword)}`);
  } catch {
    // ignore
  }
}

function isTerminalSessionError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.fkCode === 201 &&
    (msg.includes('session') ||
      msg.includes('timeout') ||
      msg.includes('sign') ||
      msg.includes('time') ||
      msg.includes('key') ||
      msg.includes('login'))
  );
}

function normalizeTerminalBaseUrl(baseUrl = '', provider = '') {
  let url = String(baseUrl || '').trim().replace(/\/+$/, '');
  const p = String(provider || '').toLowerCase();
  if (url.includes('orionstars.vip:8833')) {
    url = url.replace(':8833', ':8033');
  }
  if (p.includes('orion') && /:88\d{2}$/.test(url) && !url.includes(':8033')) {
    url = url.replace(/:88\d{2}$/, ':8033');
  }
  if ((p.includes('milky') || url.includes('milkywayapp')) && url.includes(':8034')) {
    url = url.replace(':8034', ':8033');
  }
  return url;
}

export function sanitizeFireKirinAccount(rawAccount, apiConfig = {}) {
  const vendor = detectTerminalVendor(apiConfig);
  const padPrefix =
    vendor === 'pandamaster' ? 'pm' : vendor === 'firekirin' ? 'fk' : vendor === 'milkyway' ? 'mw' : 'gs';
  let clean = String(rawAccount || '').replace(/[^a-zA-Z0-9_]/g, '');
  if (clean.length < 6) {
    clean = `${padPrefix}_${clean}`.padEnd(6, '0');
  }
  return clean.slice(0, 32);
}

function resolveFireKirinConfig(apiConfig = {}) {
  const preset = resolveTerminalPreset(apiConfig);
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  const vendor = detectTerminalVendor(apiConfig);
  const envPrefix = TERMINAL_ENV_PREFIX[vendor] || '';
  const envBase = envPrefix ? String(process.env[`${envPrefix}_BASE_URL`] || '').trim() : '';
  const envAgent = envPrefix ? String(process.env[`${envPrefix}_AGENT_NAME`] || '').trim() : '';
  const envSecret = envPrefix
    ? String(process.env[`${envPrefix}_AGENT_PASSWORD`] || '').trim()
    : '';

  const baseUrl = normalizeTerminalBaseUrl(
    (apiConfig.baseUrl || envBase || preset.baseUrl || '').trim().replace(/\/+$/, ''),
    provider
  );
  const agentName = String(apiConfig.agentId || apiConfig.agentName || envAgent || '').trim();
  const agentPassword = String(
    apiConfig.apiSecret || apiConfig.apiKey || envSecret || ''
  ).trim();
  const label = preset.label;

  if (!baseUrl) {
    throw new Error(`${label} base URL is missing in Admin Panel → Games & APIs.`);
  }
  if (!agentName || !agentPassword) {
    throw new Error(
      `${label} credentials missing: set Agent Name & Agent Password in Admin Panel → Games & APIs.`
    );
  }
  return { baseUrl, agentName, agentPassword, label, vendor };
}

async function sendFireKirinRawOnce(url, body, label) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await ipv4Fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'GameStrike-Terminal-API/1.0',
      },
      body,
      signal: controller.signal,
    });

    if (res.status === 403) {
      throw new Error('Terminal game API HTTP 403: Server IP may not be whitelisted with the game provider.');
    }

    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      const err = new Error(
        `${label} HTTP ${res.status}: upstream error (not JSON). Panda/MW APIs often return 502 until VPS IP is whitelisted. Body: ${text.slice(0, 80)}`
      );
      err.httpStatus = res.status;
      throw err;
    }

    if (Number(json.code) !== 200) {
      const err = new Error(`[${label} Code ${json.code}] ${json.msg || 'Request failed'}`);
      err.fkCode = Number(json.code);
      err.httpStatus = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

async function sendFireKirinRaw(baseUrl, action, params = {}, label = 'Terminal Game API', vendor = '') {
  const formParams = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      formParams.append(k, String(v));
    }
  }
  const body = formParams.toString();
  const urlBody = `${baseUrl}/ws/service.ashx?action=${encodeURIComponent(action)}`;
  const urlQuery = `${urlBody}&${body}`;

  try {
    return await sendFireKirinRawOnce(urlBody, body, label);
  } catch (err) {
    const status = Number(err.httpStatus || 0);
    const isPanda =
      vendor === 'pandamaster' || String(baseUrl).toLowerCase().includes('pandamaster');
    const isMilky =
      vendor === 'milkyway' || String(baseUrl).toLowerCase().includes('milkywayapp');
    const tryQueryRetry =
      (isPanda || isMilky) && (status === 502 || status === 504 || status === 0);
    if (tryQueryRetry) {
      try {
        return await sendFireKirinRawOnce(urlQuery, body, label);
      } catch (retryErr) {
        err = retryErr;
      }
    }
    const causeCode = err?.cause?.code || err?.code || '';
    const causeMsg = err?.cause?.message || '';
    if (
      err.name === 'AbortError' ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      causeCode === 'ETIMEDOUT'
    ) {
      throw new Error(`${label} connection timed out (${baseUrl}). ${vpsWhitelistHint(label, baseUrl)}`);
    }
    if (causeCode || causeMsg) {
      throw new Error(`${label} network error (${causeCode || causeMsg}) on ${baseUrl}`);
    }
    throw err;
  }
}

export async function fireKirinAgentLogin(apiConfig = {}, forceRefresh = false) {
  const { baseUrl, agentName, agentPassword, label, vendor } = resolveFireKirinConfig(apiConfig);
  const cacheKey = `${baseUrl}::${agentName}::${md5(agentPassword)}`;
  const cached = sessionCache.get(cacheKey);
  const shortCache = 45 * 1000;
  if (!forceRefresh && cached && Date.now() - cached.loggedInAt < shortCache) {
    return { ...cached, baseUrl, agentName, label, vendor };
  }

  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const cfg = {
        ...apiConfig,
        baseUrl,
        _terminalTimeMs: attempt === 1,
      };
      const useMs = Boolean(cfg._terminalTimeMs);
      const time = nextTimestamp(cfg, useMs);
      const data = await sendFireKirinRaw(
        baseUrl,
        'agentLogin',
        {
          agentName,
          agentPasswd: md5(agentPassword),
          time,
        },
        label,
        vendor
      );

      if (!data.agentKey) {
        throw new Error(`${label} agentLogin did not return agentKey.`);
      }

      const session = {
        agentKey: String(data.agentKey),
        balance: String(data.Balance ?? data.balance ?? '0'),
        loggedInAt: Date.now(),
      };
      sessionCache.set(cacheKey, session);
      return { ...session, baseUrl, agentName, label, vendor };
    } catch (err) {
      lastErr = err;
      sessionCache.delete(cacheKey);
      if (attempt < 2 && isTerminalSessionError(err)) continue;
      const hint =
        vendor === 'milkyway' && isTerminalSessionError(err)
          ? ' Use your Milky Way store agent password (plain text), close other MW agent logins, and whitelist VPS IP on port 8033.'
          : '';
      if (hint && !String(err.message || '').includes('Milky Way store')) {
        throw new Error(`${err.message}${hint}`);
      }
      throw err;
    }
  }
  throw lastErr;
}

async function callFireKirinSigned(action, params = {}, apiConfig = {}, retry = 0) {
  const cfg = {
    ...apiConfig,
    _terminalTimeMs: retry === 1,
  };
  const session = await fireKirinAgentLogin(cfg, true);
  const label = session.label || resolveTerminalPreset(apiConfig).label;
  const time = nextTimestamp(cfg, Boolean(cfg._terminalTimeMs));
  const sign = md5(
    `${session.agentName.toLowerCase()}${String(time)}${session.agentKey.toLowerCase()}`
  );

  const vendor = session.vendor || detectTerminalVendor(apiConfig);
  try {
    return await sendFireKirinRaw(
      session.baseUrl,
      action,
      {
        ...params,
        agentName: session.agentName,
        time,
        sign,
      },
      label,
      vendor
    );
  } catch (err) {
    const msg = String(err.message || '').toLowerCase();
    if (
      retry < 2 &&
      (err.fkCode === 201 ||
        msg.includes('sign') ||
        msg.includes('key') ||
        msg.includes('login') ||
        msg.includes('session') ||
        msg.includes('timeout'))
    ) {
      clearTerminalSessionCache(apiConfig);
      return callFireKirinSigned(action, params, apiConfig, retry + 1);
    }
    throw err;
  }
}

export async function fireKirinAddUser({ account, loginPwd }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(account, apiConfig);
  const pwd = String(loginPwd || '123456');
  try {
    await callFireKirinSigned(
      'registerUser',
      {
        account: cleanAccount,
        passwd: md5(pwd),
      },
      apiConfig
    );
  } catch (err) {
    const msg = String(err.message || '').toLowerCase();
    if (!msg.includes('exist') && !msg.includes('duplicate') && !msg.includes('already')) {
      throw err;
    }
  }
  return {
    accountName: cleanAccount,
    userId: cleanAccount,
    loginPwd: pwd,
  };
}

export async function fireKirinGetPlayerBalance(userIdOrAccount, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount, apiConfig);
  const res = await callFireKirinSigned('queryInfo', { account: cleanAccount }, apiConfig);
  return {
    userId: cleanAccount,
    gameId: res.gameId,
    userBalance: Number(res.userbalance ?? 0),
    agentBalance: Number(res.agentBalance ?? 0),
    webLoginUrl: res.webLoginUrl || '',
  };
}

export async function fireKirinGetAgentBalance(apiConfig = {}) {
  clearTerminalSessionCache(apiConfig);
  const session = await fireKirinAgentLogin(apiConfig, true);
  return { agentBalance: session.balance };
}

function fkDollarAmount(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(1, Math.ceil(n));
}

export async function fireKirinRecharge({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount, apiConfig);
  const intAmount = fkDollarAmount(amount);
  const res = await callFireKirinSigned(
    'recharge',
    { account: cleanAccount, amount: intAmount },
    apiConfig
  );
  return { account: cleanAccount, amount: intAmount, raw: res };
}

export async function fireKirinWithdraw({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount, apiConfig);
  const intAmount = fkDollarAmount(amount);
  const res = await callFireKirinSigned(
    'redeem',
    { account: cleanAccount, amount: intAmount },
    apiConfig
  );
  return { account: cleanAccount, amount: intAmount, raw: res };
}

export async function fireKirinResetPassword({ userIdOrAccount, newPassword }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount, apiConfig);
  const pwd = String(newPassword || '');
  if (pwd.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  // Administrator override mode: omit old passwd per FK doc
  const passwdNew = md5(pwd);
  await callFireKirinSigned(
    'changePasswd',
    {
      account: cleanAccount,
      passwdnew: passwdNew,
      passwdNew,
    },
    apiConfig
  );
  return { userId: cleanAccount, reset: true };
}

export async function fireKirinGetGameList(apiConfig = {}) {
  const res = await callFireKirinSigned('getgamelist', {}, apiConfig);
  const raw = res.data ?? res.Data ?? res.list ?? [];
  const list = Array.isArray(raw) ? raw : [];
  return { games: list, count: list.length };
}
