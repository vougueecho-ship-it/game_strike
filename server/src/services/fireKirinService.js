import crypto from 'crypto';
import { ipv4Fetch } from '../lib/ipv4Fetch.js';

function vpsWhitelistHint() {
  const ip = String(process.env.VPS_PUBLIC_IP || '2.25.218.82').trim();
  return `Ask Fire Kirin support to whitelist your server IPv4 (${ip}) for outbound HTTPS to firekirin.xyz port 8034. Until then connections will time out (not a wrong password).`;
}

/**
 * Fire Kirin Game API Service (FK Game API Ver=2026.07.28 / 260828)
 * Protocol: POST /ws/service.ashx?action=<action> (application/x-www-form-urlencoded)
 * Sign: md5((agentName + time + agentKey).toLowerCase())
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

const DEFAULT_FK_BASE_URL = 'https://firekirin.xyz:8034';

function resolveTerminalPreset(apiConfig = {}) {
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  if (TERMINAL_ASHX_PRESETS[provider]) return TERMINAL_ASHX_PRESETS[provider];
  const base = String(apiConfig.baseUrl || '').toLowerCase();
  if (base.includes('milkywayapp')) return TERMINAL_ASHX_PRESETS.milkyway;
  if (base.includes('pandamaster')) return TERMINAL_ASHX_PRESETS.pandamaster;
  if (base.includes('orionstars')) return TERMINAL_ASHX_PRESETS.orionstars;
  if (base.includes('firekirin')) return TERMINAL_ASHX_PRESETS.firekirin;
  return TERMINAL_ASHX_PRESETS.firekirin;
}

// Cache dynamic agentKey per (baseUrl + agentName)
const sessionCache = new Map();
const lastTimestampUsed = new Map();

function md5(str) {
  return crypto.createHash('md5').update(String(str)).digest('hex').toLowerCase();
}

/** Doc examples use 10-digit Unix seconds; some live hosts accept ms — we retry both on 201. */
function nextTimestamp(apiConfig = {}, useMilliseconds = false) {
  const scope = `${String(apiConfig.baseUrl || apiConfig.provider || 'default')}:${useMilliseconds ? 'ms' : 's'}`;
  let ts = useMilliseconds ? Date.now() : Math.floor(Date.now() / 1000);
  const prev = Number(lastTimestampUsed.get(scope) || 0);
  if (ts <= prev) ts = prev + 1;
  lastTimestampUsed.set(scope, ts);
  return ts;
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
  return url;
}

export function sanitizeFireKirinAccount(rawAccount) {
  let clean = String(rawAccount || '').replace(/[^a-zA-Z0-9_]/g, '');
  if (clean.length < 6) {
    clean = `fk_${clean}`.padEnd(6, '0');
  }
  return clean.slice(0, 32);
}

function resolveFireKirinConfig(apiConfig = {}) {
  const preset = resolveTerminalPreset(apiConfig);
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  const isFk =
    provider === 'firekirin' ||
    provider === 'fire-kirin' ||
    String(apiConfig.baseUrl || '').toLowerCase().includes('firekirin');

  const baseUrl = normalizeTerminalBaseUrl(
    (
      apiConfig.baseUrl ||
      (isFk ? process.env.FIREKIRIN_BASE_URL : '') ||
      preset.baseUrl ||
      DEFAULT_FK_BASE_URL
    )
      .trim()
      .replace(/\/+$/, ''),
    provider
  );
  const agentName = String(
    apiConfig.agentId ||
      apiConfig.agentName ||
      (isFk ? process.env.FIREKIRIN_AGENT_NAME : '') ||
      ''
  ).trim();
  const agentPassword = String(
    apiConfig.apiSecret ||
      apiConfig.apiKey ||
      (isFk ? process.env.FIREKIRIN_AGENT_PASSWORD : '') ||
      ''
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
  return { baseUrl, agentName, agentPassword, label };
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
        'User-Agent': 'GameStrike-FK-Client/1.0',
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

async function sendFireKirinRaw(baseUrl, action, params = {}, label = 'Terminal Game API') {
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
    const isPanda = String(baseUrl).toLowerCase().includes('pandamaster');
    if (isPanda && (status === 502 || status === 504 || status === 0)) {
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
      throw new Error(`${label} connection timed out (${baseUrl}). ${vpsWhitelistHint()}`);
    }
    if (causeCode || causeMsg) {
      throw new Error(`${label} network error (${causeCode || causeMsg}) on ${baseUrl}`);
    }
    throw err;
  }
}

export async function fireKirinAgentLogin(apiConfig = {}, forceRefresh = false) {
  const { baseUrl, agentName, agentPassword, label } = resolveFireKirinConfig(apiConfig);
  const cacheKey = `${baseUrl}::${agentName}::${md5(agentPassword)}`;
  const cached = sessionCache.get(cacheKey);
  const shortCache = 45 * 1000;
  if (!forceRefresh && cached && Date.now() - cached.loggedInAt < shortCache) {
    return { ...cached, baseUrl, agentName, label };
  }

  const useMs = Boolean(apiConfig._terminalTimeMs);
  const time = nextTimestamp(apiConfig, useMs);
  const data = await sendFireKirinRaw(
    baseUrl,
    'agentLogin',
    {
      agentName,
      agentPasswd: md5(agentPassword),
      time,
    },
    label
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
  return { ...session, baseUrl, agentName, label };
}

async function callFireKirinSigned(action, params = {}, apiConfig = {}, retry = 0) {
  const cfg = {
    ...apiConfig,
    _terminalTimeMs: retry === 1,
  };
  const session = await fireKirinAgentLogin(cfg, retry > 0);
  const label = session.label || resolveTerminalPreset(apiConfig).label;
  const time = nextTimestamp(cfg, Boolean(cfg._terminalTimeMs));
  const sign = md5(
    `${session.agentName.toLowerCase()}${String(time)}${session.agentKey.toLowerCase()}`
  );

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
      label
    );
  } catch (err) {
    const msg = String(err.message || '').toLowerCase();
    if (
      retry < 2 &&
      (err.fkCode === 201 ||
        msg.includes('sign') ||
        msg.includes('key') ||
        msg.includes('login') ||
        msg.includes('session'))
    ) {
      const { baseUrl, agentName, agentPassword } = resolveFireKirinConfig(apiConfig);
      sessionCache.delete(`${baseUrl}::${agentName}::${md5(agentPassword)}`);
      return callFireKirinSigned(action, params, apiConfig, retry + 1);
    }
    throw err;
  }
}

export async function fireKirinAddUser({ account, loginPwd }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(account);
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
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount);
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
  const session = await fireKirinAgentLogin(apiConfig, true);
  return { agentBalance: session.balance };
}

function fkDollarAmount(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(1, Math.ceil(n));
}

export async function fireKirinRecharge({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount);
  const intAmount = fkDollarAmount(amount);
  const res = await callFireKirinSigned(
    'recharge',
    { account: cleanAccount, amount: intAmount },
    apiConfig
  );
  return { account: cleanAccount, amount: intAmount, raw: res };
}

export async function fireKirinWithdraw({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount);
  const intAmount = fkDollarAmount(amount);
  const res = await callFireKirinSigned(
    'redeem',
    { account: cleanAccount, amount: intAmount },
    apiConfig
  );
  return { account: cleanAccount, amount: intAmount, raw: res };
}

export async function fireKirinResetPassword({ userIdOrAccount, newPassword }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount);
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
