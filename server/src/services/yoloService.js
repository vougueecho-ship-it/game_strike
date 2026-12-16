/**
 * YOLO Store API Service (Sanctum Bearer Token)
 * Spec: yolo-store.html (Upstream Base URL: https://agent.yolo777.game/api)
 *
 * Key protocol rules from spec:
 * - POST /login?username=<username>&password=<password> (query params + Accept + User-Agent)
 * - Authorization: Bearer <token> on all subsequent endpoints
 * - user_id MUST be an integer (resolved from /create_player or /list_my_hierarchy)
 * - 3-second Redis concurrency lock per user_id (auto-paces / retries once on 429)
 */

import { ipv4Fetch } from '../lib/ipv4Fetch.js';

const DEFAULT_YOLO_BASE_URL = 'https://agent.yolo777.game/api';

const tokenCache = new Map();
const userCooldownMap = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveYoloConfig(apiConfig = {}) {
  const baseUrl = String(
    apiConfig.baseUrl || process.env.YOLO_BASE_URL || DEFAULT_YOLO_BASE_URL
  )
    .trim()
    .replace(/\/+$/, '');
  const username = String(
    apiConfig.agentId || apiConfig.username || process.env.YOLO_USERNAME || ''
  ).trim();
  const password = String(
    apiConfig.apiSecret || apiConfig.apiKey || process.env.YOLO_PASSWORD || ''
  ).trim();

  if (!baseUrl) {
    throw new Error('YOLO 777 API Base URL is missing in Admin Panel → Games & APIs.');
  }
  if (!username || !password) {
    throw new Error(
      'YOLO 777 credentials missing: set Store Username & Store Password in Admin Panel → Games & APIs.'
    );
  }
  return { baseUrl, username, password };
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
      `YOLO 777 connection timed out (${baseUrl}) — confirm VPS IP (2.25.218.82) is whitelisted or check API Base URL.`
    );
  }
  if (causeCode || causeMsg) {
    return new Error(`YOLO 777 network error (${causeCode || causeMsg}) on ${baseUrl}`);
  }
  return err;
}

export async function yoloLogin(apiConfig = {}, forceRefresh = false) {
  const { baseUrl, username, password } = resolveYoloConfig(apiConfig);
  const cacheKey = `${baseUrl}::${username}::${password}`;
  const cached = tokenCache.get(cacheKey);

  if (!forceRefresh && cached && Date.now() - cached.loggedInAt < 20 * 60 * 1000) {
    return { ...cached, baseUrl, username };
  }

  const qs = new URLSearchParams({ username, password }).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await ipv4Fetch(`${baseUrl}/login?${qs}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GameStrike-YOLO-Client/1.0',
      },
      signal: controller.signal,
    });

    const json = await res.json().catch(() => null);
    if (!json) {
      throw new Error(`YOLO 777 login returned non-JSON (HTTP ${res.status})`);
    }
    if (!res.ok || Number(json.code) !== 200 || !json.token) {
      const msg = json.message || json.msg || `HTTP ${res.status}`;
      throw new Error(`YOLO 777 login failed: ${msg}`);
    }

    const session = {
      token: String(json.token),
      agentId: json.userinfo?.AgentID ?? '',
      agentAccount: String(json.userinfo?.AgentAccount || username),
      score: String(json.userinfo?.Score ?? '0.00'),
      channelId: json.userinfo?.ChannelID ?? '',
      loggedInAt: Date.now(),
    };
    tokenCache.set(cacheKey, session);
    return { ...session, baseUrl, username };
  } catch (err) {
    throw wrapNetworkError(baseUrl, err);
  } finally {
    clearTimeout(timer);
  }
}

async function paceForUserId(userId) {
  if (!userId) return;
  const key = String(userId);
  const lastAt = userCooldownMap.get(key) || 0;
  const elapsed = Date.now() - lastAt;
  if (elapsed < 3100) {
    await sleep(3100 - elapsed);
  }
  userCooldownMap.set(key, Date.now());
}

async function callYoloEndpoint(
  method,
  endpointPath,
  body = null,
  apiConfig = {},
  { retryAuth = 0, retryLock = 0, paceUserId = null } = {}
) {
  if (paceUserId) await paceForUserId(paceUserId);

  const session = await yoloLogin(apiConfig, retryAuth > 0);
  const endpoint = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const url = `${session.baseUrl}${endpoint}`;

  const options = {
    method,
    headers: {
      Authorization: `Bearer ${session.token}`,
      Accept: 'application/json',
      'User-Agent': 'GameStrike-YOLO-Client/1.0',
    },
  };

  if (body && method !== 'GET') {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  options.signal = controller.signal;

  let json = null;
  let status = 0;
  try {
    const res = await ipv4Fetch(url, options);
    status = res.status;
    json = await res.json().catch(() => null);
  } catch (err) {
    clearTimeout(timer);
    throw wrapNetworkError(session.baseUrl, err);
  }
  clearTimeout(timer);

  if (status === 401 && retryAuth === 0) {
    return callYoloEndpoint(method, endpointPath, body, apiConfig, {
      retryAuth: 1,
      retryLock,
      paceUserId: null,
    });
  }

  if (status === 429 && retryLock === 0) {
    await sleep(3200);
    return callYoloEndpoint(method, endpointPath, body, apiConfig, {
      retryAuth,
      retryLock: 1,
      paceUserId: null,
    });
  }

  if (!json) {
    throw new Error(`YOLO 777 returned non-JSON response (HTTP ${status})`);
  }

  if (status >= 400 || (json.code !== undefined && Number(json.code) !== 200)) {
    const errText =
      json.message ||
      json.msg ||
      (json.errors ? JSON.stringify(json.errors) : '') ||
      `YOLO 777 API error (HTTP ${status})`;
    throw new Error(errText);
  }

  return json;
}

export function sanitizeYoloAccount(rawAccount) {
  let clean = String(rawAccount || '').replace(/[^a-zA-Z0-9]/g, '');
  if (clean.length < 6) {
    clean = `gs${clean}`.padEnd(6, '0');
  }
  return clean.slice(0, 24);
}

export async function yoloFindPlayerByAccount(accountName, apiConfig = {}) {
  const target = String(accountName || '').trim().toLowerCase();
  if (!target) return null;

  const perPage = 200;
  for (let page = 1; page <= 25; page += 1) {
    const res = await callYoloEndpoint(
      'POST',
      '/list_my_hierarchy',
      { page, per_page: perPage, lang: 'en' },
      apiConfig
    );
    const lists = Array.isArray(res.data?.lists) ? res.data.lists : [];
    const found = lists.find(
      (item) =>
        String(item.account || '').trim().toLowerCase() === target ||
        String(item.user_id || '') === target
    );
    if (found) return found;
    if (lists.length < perPage) break;
  }
  return null;
}

export async function yoloResolveUserId(userIdOrAccount, apiConfig = {}) {
  const str = String(userIdOrAccount || '').trim();
  if (!str) throw new Error('Player ID or account name is required.');
  if (/^\d+$/.test(str)) return Number(str);

  const player = await yoloFindPlayerByAccount(str, apiConfig);
  if (!player?.user_id) {
    throw new Error(`Player "${str}" not found under this YOLO Store hierarchy.`);
  }
  return Number(player.user_id);
}

export async function yoloAddUser({ account, loginPwd }, apiConfig = {}) {
  const cleanAccount = sanitizeYoloAccount(account);
  const rawPwd = String(loginPwd || 'pass8896')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 24);
  const pwd = rawPwd.length >= 6 ? rawPwd : `${rawPwd}123456`.slice(0, 8);

  // Try without optional recharge_amount first (passing recharge_amount: 0 can trigger HTTP 500 on some stores),
  // then fall back to explicit recharge_amount: 0 and query/form-encoded retry if upstream returns Server Error.
  const attempts = [
    () =>
      callYoloEndpoint(
        'POST',
        '/create_player',
        { account: cleanAccount, password: pwd },
        apiConfig,
        { retryAuth: 1 }
      ),
    () =>
      callYoloEndpoint(
        'POST',
        '/create_player',
        { account: cleanAccount, password: pwd, recharge_amount: 0 },
        apiConfig,
        { retryAuth: 1 }
      ),
    async () => {
      const session = await yoloLogin(apiConfig, true);
      const qs = new URLSearchParams({
        account: cleanAccount,
        password: pwd,
        recharge_amount: '0',
      }).toString();
      const res = await ipv4Fetch(`${session.baseUrl}/create_player?${qs}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.token}`,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'GameStrike-YOLO-Client/1.0',
        },
        body: qs,
      });
      const json = await res.json().catch(() => null);
      if (!json || res.status >= 400 || (json.code !== undefined && Number(json.code) !== 200)) {
        const msg = json?.message || json?.msg || `HTTP ${res.status}`;
        throw new Error(`YOLO /create_player failed (HTTP ${res.status}): ${msg}`);
      }
      return json;
    },
  ];

  let res = null;
  let lastErr = null;
  for (let i = 0; i < attempts.length; i += 1) {
    try {
      res = await attempts[i]();
      break;
    } catch (err) {
      lastErr = err;
      const m = String(err?.message || '').toLowerCase();
      if (!m.includes('server error') && !m.includes('500')) {
        throw err;
      }
    }
  }
  if (!res) throw lastErr || new Error('YOLO 777 create_player failed');

  return {
    accountName: String(res.userinfo?.account || cleanAccount),
    userId: String(res.userinfo?.UserID || res.userinfo?.user_id || ''),
    loginPwd: String(res.userinfo?.password || pwd),
  };
}

export async function yoloGetAgentBalance(apiConfig = {}) {
  const session = await yoloLogin(apiConfig, true);
  return {
    agentBalance: session.score,
    agentId: session.agentId,
    channelId: session.channelId,
  };
}

export async function yoloGetPlayerBalance(userIdOrAccount, apiConfig = {}) {
  const userId = await yoloResolveUserId(userIdOrAccount, apiConfig);
  const res = await callYoloEndpoint(
    'POST',
    '/get_player_balance',
    { user_id: userId, lang: 'en' },
    apiConfig,
    { paceUserId: userId }
  );
  return {
    userId: String(res.data?.user_id ?? userId),
    userBalance: Number(res.data?.balance ?? 0),
  };
}

export async function yoloRecharge({ userIdOrAccount, amount, orderId }, apiConfig = {}) {
  const userId = await yoloResolveUserId(userIdOrAccount, apiConfig);
  const cleanAmount = Math.max(1, Math.round(Number(amount)));
  const res = await callYoloEndpoint(
    'POST',
    '/change_score',
    {
      user_id: userId,
      type: 1,
      recharge_amount: cleanAmount,
      remark: String(orderId || 'GameStrike Load').slice(0, 512),
    },
    apiConfig,
    { paceUserId: userId }
  );
  return { userId: String(userId), amount: cleanAmount, raw: res };
}

export async function yoloWithdraw({ userIdOrAccount, amount, orderId }, apiConfig = {}) {
  const userId = await yoloResolveUserId(userIdOrAccount, apiConfig);
  const cleanAmount = Math.max(1, Math.round(Number(amount)));
  const res = await callYoloEndpoint(
    'POST',
    '/change_score',
    {
      user_id: userId,
      type: 2,
      recharge_amount: cleanAmount,
      remark: String(orderId || 'GameStrike Redeem').slice(0, 512),
    },
    apiConfig,
    { paceUserId: userId }
  );
  return { userId: String(userId), amount: cleanAmount, raw: res };
}

export async function yoloResetPassword({ userIdOrAccount, newPassword }, apiConfig = {}) {
  const userId = await yoloResolveUserId(userIdOrAccount, apiConfig);
  const pwd = String(newPassword || '');
  if (pwd.length < 6 || pwd.length > 24) {
    throw new Error('YOLO password must be 6 to 24 characters.');
  }
  await callYoloEndpoint(
    'POST',
    '/reset_player_password',
    { user_id: userId, new_password: pwd, lang: 'en' },
    apiConfig,
    { paceUserId: userId }
  );
  return { userId: String(userId), reset: true };
}

export async function yoloForcePlayerOffline(userIdOrAccount, apiConfig = {}) {
  const userId = await yoloResolveUserId(userIdOrAccount, apiConfig);
  const res = await callYoloEndpoint(
    'POST',
    '/kick_player',
    { user_id: userId },
    apiConfig,
    { paceUserId: userId }
  );
  return {
    userId: String(userId),
    offline: true,
    note: res.message === 'failed' ? 'Player was already offline' : 'Player kicked from room',
  };
}

export async function yoloGetGameList(apiConfig = {}) {
  const res = await callYoloEndpoint('GET', '/game_list', null, apiConfig);
  return res.data || {};
}

export async function yoloGetGameUrl({ userIdOrAccount, gameId, backUrl }, apiConfig = {}) {
  const userId = await yoloResolveUserId(userIdOrAccount, apiConfig);
  const res = await callYoloEndpoint(
    'POST',
    '/get_game_url',
    {
      user_id: userId,
      game_id: Number(gameId),
      lang: 'en',
      back_url: backUrl,
    },
    apiConfig,
    { paceUserId: userId }
  );
  return { gameUrl: res.game_url || '' };
}
