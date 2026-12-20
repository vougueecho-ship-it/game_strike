import crypto from 'crypto';
import { ipv4Fetch } from '../lib/ipv4Fetch.js';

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
let lastTimestampUsed = 0;

function md5(str) {
  return crypto.createHash('md5').update(String(str)).digest('hex').toLowerCase();
}

function nextTimestamp() {
  let ts = Math.floor(Date.now() / 1000);
  if (ts <= lastTimestampUsed) {
    ts = lastTimestampUsed + 1;
  }
  lastTimestampUsed = ts;
  return ts;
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

  const baseUrl = (
    apiConfig.baseUrl ||
    (isFk ? process.env.FIREKIRIN_BASE_URL : '') ||
    preset.baseUrl ||
    DEFAULT_FK_BASE_URL
  )
    .trim()
    .replace(/\/+$/, '');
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

async function sendFireKirinRaw(baseUrl, action, params = {}) {
  const url = `${baseUrl}/ws/service.ashx?action=${encodeURIComponent(action)}`;
  const formParams = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) {
      formParams.append(k, String(v));
    }
  }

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
      body: formParams.toString(),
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
      throw new Error(`Fire Kirin returned non-JSON response (HTTP ${res.status}): ${text.slice(0, 120)}`);
    }

    if (Number(json.code) !== 200) {
      const err = new Error(`[Fire Kirin Code ${json.code}] ${json.msg || 'Request failed'}`);
      err.fkCode = Number(json.code);
      throw err;
    }
    return json;
  } catch (err) {
    const causeCode = err?.cause?.code || err?.code || '';
    const causeMsg = err?.cause?.message || '';
    if (
      err.name === 'AbortError' ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      causeCode === 'ETIMEDOUT'
    ) {
      throw new Error(
        `Fire Kirin connection timed out (${baseUrl}) — confirm VPS IP (2.25.218.82) is whitelisted by Fire Kirin or check API Base URL.`
      );
    }
    if (causeCode || causeMsg) {
      throw new Error(`Fire Kirin network error (${causeCode || causeMsg}) on ${baseUrl}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fireKirinAgentLogin(apiConfig = {}, forceRefresh = false) {
  const { baseUrl, agentName, agentPassword, label } = resolveFireKirinConfig(apiConfig);
  const cacheKey = `${baseUrl}::${agentName}::${md5(agentPassword)}`;
  const cached = sessionCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.loggedInAt < 10 * 60 * 1000) {
    return { ...cached, baseUrl, agentName };
  }

  const time = nextTimestamp();
  const data = await sendFireKirinRaw(baseUrl, 'agentLogin', {
    agentName,
    agentPasswd: md5(agentPassword),
    time,
  });

  if (!data.agentKey) {
    throw new Error(`${label} agentLogin did not return agentKey.`);
  }

  const session = {
    agentKey: String(data.agentKey),
    balance: String(data.Balance ?? data.balance ?? '0'),
    loggedInAt: Date.now(),
  };
  sessionCache.set(cacheKey, session);
  return { ...session, baseUrl, agentName };
}

async function callFireKirinSigned(action, params = {}, apiConfig = {}, retry = 0) {
  const session = await fireKirinAgentLogin(apiConfig, retry > 0);
  const time = nextTimestamp();
  const sign = md5(
    `${session.agentName.toLowerCase()}${String(time)}${session.agentKey.toLowerCase()}`
  );

  try {
    return await sendFireKirinRaw(session.baseUrl, action, {
      ...params,
      agentName: session.agentName,
      time,
      sign,
    });
  } catch (err) {
    const msg = String(err.message || '').toLowerCase();
    if (
      retry === 0 &&
      (err.fkCode === 201 || msg.includes('sign') || msg.includes('key') || msg.includes('login'))
    ) {
      return callFireKirinSigned(action, params, apiConfig, 1);
    }
    throw err;
  }
}

export async function fireKirinAddUser({ account, loginPwd }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(account);
  const pwd = String(loginPwd || '123456');
  await callFireKirinSigned(
    'registerUser',
    {
      account: cleanAccount,
      passwd: md5(pwd),
    },
    apiConfig
  );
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

export async function fireKirinRecharge({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount);
  const intAmount = Math.max(1, Math.round(Number(amount)));
  const res = await callFireKirinSigned(
    'recharge',
    { account: cleanAccount, amount: intAmount },
    apiConfig
  );
  return { account: cleanAccount, amount: intAmount, raw: res };
}

export async function fireKirinWithdraw({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = sanitizeFireKirinAccount(userIdOrAccount);
  const intAmount = Math.max(1, Math.round(Number(amount)));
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
  await callFireKirinSigned(
    'changePasswd',
    {
      account: cleanAccount,
      passwdNew: md5(pwd),
    },
    apiConfig
  );
  return { userId: cleanAccount, reset: true };
}
