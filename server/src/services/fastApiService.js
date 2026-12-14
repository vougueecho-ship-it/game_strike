/**
 * FastApi Game Platform Service (E-Star, Ultra Thunder, Dragon Fury)
 * Spec: games_Api/FastApi Documentation Eng_20250624.pdf
 *
 * Protocol summary:
 * - POST <baseUrl>/fast/user/<action> with Content-Type: application/x-www-form-urlencoded
 * - Common params: appid, timestamp (ms, 5-min window), requestid (<=64 alphanumeric), sign
 * - Sign: sort remaining keys ascending, join as k=v with '&', append appsecret, lowercase MD5
 * - IPv4 forced via ipv4Fetch so VPS whitelisted IP (2.25.218.82) matches provider firewall
 */

import crypto from 'crypto';
import { ipv4Fetch } from '../lib/ipv4Fetch.js';

const FASTAPI_DEFAULT_URLS = {
  estar: 'https://papi.estar88.club',
  'e-star': 'https://papi.estar88.club',
  egames: 'https://papi.estar88.club',
  ultrathunder: 'https://www.ultrathunder.mobi',
  'ultra-thunder': 'https://www.ultrathunder.mobi',
  dragonfury: 'https://www.dragonfury.club',
  'dragon-fury': 'https://www.dragonfury.club',
};

const FASTAPI_ERROR_CODES = {
  1: 'New User Created',
  2: 'User Does Not Exist on game server',
  3: 'Parameter Error',
  4: 'Invalid Signature (verify App ID & App Secret)',
  5: 'Agent Account Banned',
  6: 'Account length error (must be 3-16 characters)',
  7: 'Account format error (letters and numbers only)',
  8: 'Password length error (must be 6-16 characters)',
  9: 'Password format error (must include letters and numbers)',
  10: 'Duplicate Request ID (please retry)',
  11: 'Database Error on game server',
  12: 'User Already Exists on game server',
  13: 'Top Up / Deposit Failed',
  14: 'Insufficient Credit in Agent balance',
  15: 'Withdrawal Failed from game server',
  16: 'Get Balance Failed',
  17: 'Operation Not Allowed While Player Is In Game (ask player to exit game lobby)',
  18: 'Game System Is Under Maintenance',
  19: 'Requested API Endpoint Does Not Exist',
  20: 'Password error',
  21: 'Agent Name or Password error',
  22: 'Platform Not Configured',
};

// Maps full_account (with agent prefix) -> raw account (without prefix) returned by /fast/user/create
const fullToRawAccountCache = new Map();

function md5Hex(input) {
  return crypto.createHash('md5').update(String(input), 'utf8').digest('hex');
}

function generateRequestId() {
  return `GS${Date.now()}${crypto.randomBytes(4).toString('hex')}`.slice(0, 32);
}

export function generateFastApiSign(params, appSecret) {
  const sortedKeys = Object.keys(params)
    .filter((key) => key !== 'sign' && params[key] !== undefined && params[key] !== null && params[key] !== '')
    .sort();
  const queryString = sortedKeys.map((key) => `${key}=${params[key]}`).join('&');
  return md5Hex(`${queryString}${appSecret}`);
}

export function decryptFastApiAppSecret(encryptedBase64, agentPassword) {
  const raw = Buffer.from(String(encryptedBase64 || ''), 'base64');
  if (raw.length <= 16) {
    throw new Error('Encrypted appsecret payload is invalid or too short.');
  }
  const iv = raw.subarray(0, 16);
  const ciphertext = raw.subarray(16);
  const keyStr = md5Hex(md5Hex(String(agentPassword || '').toLowerCase()));
  const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(keyStr, 'utf8'), iv);
  let decrypted = decipher.update(ciphertext);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString('utf8');
}

function resolveFastApiConfig(apiConfig = {}, gameMeta = {}) {
  const provider = String(apiConfig.provider || gameMeta?.slug || '').toLowerCase().trim();
  const defaultUrl = FASTAPI_DEFAULT_URLS[provider] || '';
  const baseUrl = String(apiConfig.baseUrl || defaultUrl)
    .trim()
    .replace(/\/+$/, '');
  const appId = String(apiConfig.agentId || apiConfig.apiKey || '').trim();
  const appSecret = String(apiConfig.apiSecret || '').trim();

  if (!baseUrl) {
    throw new Error(
      'FastApi API Server Domain (Base URL) is missing in Admin Panel → Games & APIs.'
    );
  }
  if (!appId || !appSecret) {
    throw new Error(
      'FastApi credentials missing: set App ID and App Secret in Admin Panel → Games & APIs.'
    );
  }
  return { baseUrl, appId, appSecret, provider };
}

function normalizeFastApiAccountInput(userIdOrAccount) {
  const raw = String(userIdOrAccount || '').trim();
  if (!raw) return '';
  if (fullToRawAccountCache.has(raw)) {
    return fullToRawAccountCache.get(raw);
  }
  // Created accounts are strictly alphanumeric [A-Za-z0-9]; agent prefixes often join via '_'
  if (raw.includes('_')) {
    return raw.split('_').pop().replace(/[^A-Za-z0-9]/g, '');
  }
  return raw;
}

function sanitizeNewAccount(account) {
  let clean = String(account || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 16);
  if (clean.length < 3) {
    clean = `gs${clean}${Math.floor(1000 + Math.random() * 8999)}`.slice(0, 16);
  }
  return clean;
}

function sanitizeFastApiPassword(password) {
  let pwd = String(password || '').replace(/[^A-Za-z0-9!@#$()%^/.,]/g, '');
  if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd) || pwd.length < 6) {
    pwd = `Gs${Math.floor(100000 + Math.random() * 899999)}`;
  }
  return pwd.slice(0, 16);
}

function wrapNetworkError(baseUrl, err) {
  const causeCode = err?.cause?.code || err?.code || '';
  const causeMsg = err?.cause?.message || '';
  if (
    err?.name === 'AbortError' ||
    causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
    causeCode === 'ETIMEDOUT'
  ) {
    return new Error(
      `FastApi connection timed out (${baseUrl}) — confirm VPS IP (2.25.218.82) is whitelisted in your agent backend or check Base URL.`
    );
  }
  if (causeCode || causeMsg) {
    return new Error(`FastApi network error (${causeCode || causeMsg}) on ${baseUrl}`);
  }
  return err;
}

async function callFastApiEndpoint(endpointPath, params = {}, apiConfig = {}, options = {}) {
  const { baseUrl, appId, appSecret } = resolveFastApiConfig(apiConfig);
  const payload = {
    appid: appId,
    timestamp: String(Date.now()),
    requestid: generateRequestId(),
    ...params,
  };
  payload.sign = generateFastApiSign(payload, appSecret);

  const formBody = new URLSearchParams();
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined && v !== null) {
      formBody.set(k, String(v));
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  let res;
  try {
    res = await ipv4Fetch(`${baseUrl}${endpointPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'GameStrike-FastApi-Client/1.0',
      },
      body: formBody.toString(),
      signal: controller.signal,
    });
  } catch (err) {
    throw wrapNetworkError(baseUrl, err);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 403) {
    throw new Error(
      `FastApi HTTP 403 Forbidden (${baseUrl}) — ensure VPS IP (2.25.218.82) is whitelisted on your agent portal.`
    );
  }

  const rawText = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error(
      `FastApi ${endpointPath} returned non-JSON (HTTP ${res.status}): ${rawText.slice(0, 140)}`
    );
  }

  const code = Number(json?.code);
  const acceptedCodes = options.acceptCodes || [200];
  if (!acceptedCodes.includes(code)) {
    const reason =
      json?.message || json?.msg || FASTAPI_ERROR_CODES[code] || `FastApi error code ${code}`;
    const err = new Error(`FastApi ${endpointPath} failed (code ${code}): ${reason}`);
    err.apiCode = code;
    err.apiMessage = reason;
    throw err;
  }

  return json;
}

export async function fastApiAgentLogin({ account, passwd, baseUrl }) {
  const cleanUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!cleanUrl || !account || !passwd) {
    throw new Error('Base URL, Agent Account, and Agent Password are required for FastApi agent login.');
  }
  const timestamp = String(Date.now());
  const requestid = generateRequestId();
  const params = { account: String(account).trim(), passwd: String(passwd), timestamp, requestid };
  const sorted = Object.keys(params).sort();
  const sign = md5Hex(sorted.map((k) => `${k}=${params[k]}`).join('&'));

  const formBody = new URLSearchParams({ ...params, sign });
  const res = await ipv4Fetch(`${cleanUrl}/fast/agent/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: formBody.toString(),
  });
  const json = await res.json().catch(() => null);
  if (!json || Number(json.code) !== 200) {
    throw new Error(json?.message || `FastApi agent login failed (HTTP ${res.status})`);
  }
  return {
    balance: json.data?.balance ?? 0,
    appId: json.data?.appid || '',
    appSecret: json.data?.appsecret_encrypted
      ? decryptFastApiAppSecret(json.data.appsecret_encrypted, passwd)
      : '',
  };
}

export async function fastApiAddUser({ account, loginPwd }, apiConfig = {}) {
  const cleanAccount = sanitizeNewAccount(account);
  const cleanPwd = sanitizeFastApiPassword(loginPwd);

  const json = await callFastApiEndpoint(
    '/fast/user/create',
    { account: cleanAccount, passwd: cleanPwd },
    apiConfig,
    { acceptCodes: [200, 1] }
  );

  const fullAccount = String(json.data?.full_account || cleanAccount).trim();
  if (fullAccount && fullAccount !== cleanAccount) {
    fullToRawAccountCache.set(fullAccount, cleanAccount);
  }

  return {
    accountName: fullAccount,
    userId: cleanAccount,
    loginPwd: cleanPwd,
    raw: json,
  };
}

export async function fastApiGetAgentBalance(apiConfig = {}) {
  const { baseUrl, appId } = resolveFastApiConfig(apiConfig);
  try {
    // FastApi /fast/user/* uses appid+appsecret; code 200 or 2 verifies signature, appid & IP whitelist.
    await callFastApiEndpoint(
      '/fast/user/balance',
      { account: 'gsprobe001' },
      apiConfig,
      { acceptCodes: [200, 2] }
    );
    return {
      agentBalance: 'Connected (FastApi Live)',
      appId,
      baseUrl,
    };
  } catch (err) {
    if (err.apiCode === 4) {
      throw new Error('FastApi Invalid Signature — verify App ID and App Secret.');
    }
    throw err;
  }
}

export async function fastApiGetPlayerBalance(userIdOrAccount, apiConfig = {}) {
  const cleanAccount = normalizeFastApiAccountInput(userIdOrAccount);
  if (!cleanAccount) {
    throw new Error('Player game account is required to fetch FastApi balance.');
  }
  const json = await callFastApiEndpoint(
    '/fast/user/balance',
    { account: cleanAccount },
    apiConfig
  );
  return {
    userId: cleanAccount,
    userBalance: Number(json.data?.balance ?? 0),
  };
}

export async function fastApiRecharge({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = normalizeFastApiAccountInput(userIdOrAccount);
  if (!cleanAccount) {
    throw new Error('Player game account is required for FastApi deposit.');
  }
  const formattedAmount = Number(Number(amount).toFixed(2));
  if (!Number.isFinite(formattedAmount) || formattedAmount <= 0) {
    throw new Error('FastApi deposit amount must be greater than 0.');
  }
  const json = await callFastApiEndpoint(
    '/fast/user/deposit',
    { account: cleanAccount, amount: formattedAmount.toString() },
    apiConfig
  );
  return {
    userId: cleanAccount,
    amount: formattedAmount,
    balance: Number(json.data?.balance ?? 0),
    orderNum: json.data?.order_num || '',
    raw: json,
  };
}

export async function fastApiWithdraw({ userIdOrAccount, amount }, apiConfig = {}) {
  const cleanAccount = normalizeFastApiAccountInput(userIdOrAccount);
  if (!cleanAccount) {
    throw new Error('Player game account is required for FastApi withdrawal.');
  }
  const formattedAmount = Number(Number(amount).toFixed(2));
  if (!Number.isFinite(formattedAmount) || formattedAmount <= 0) {
    throw new Error('FastApi withdrawal amount must be greater than 0.');
  }
  const json = await callFastApiEndpoint(
    '/fast/user/withdrawal',
    { account: cleanAccount, amount: formattedAmount.toString() },
    apiConfig
  );
  return {
    userId: cleanAccount,
    amount: formattedAmount,
    balance: Number(json.data?.balance ?? 0),
    orderNum: json.data?.order_num || '',
    raw: json,
  };
}

export async function fastApiResetPassword(
  { userIdOrAccount, newPassword, oldPassword },
  apiConfig = {}
) {
  const cleanAccount = normalizeFastApiAccountInput(userIdOrAccount);
  if (!oldPassword) {
    throw new Error(
      'FastApi password reset requires the player’s current game password (updatePasswd spec).'
    );
  }
  const cleanNewPwd = sanitizeFastApiPassword(newPassword);
  const json = await callFastApiEndpoint(
    '/fast/user/updatePasswd',
    {
      account: cleanAccount,
      passwd: String(oldPassword),
      new_passwd: cleanNewPwd,
    },
    apiConfig
  );
  return { userId: cleanAccount, reset: true, raw: json };
}
