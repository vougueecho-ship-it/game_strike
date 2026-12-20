/**
 * Unified Agent-JWT Bearer Protocol Service
 * Covers:
 * - Cash Frenzy (https://agentserver.cashfrenzy777.com)
 * - Cash Machine (https://agentserver.cashmachine777.com)
 * - Lucky Stars (https://agent.luckystars.games)
 * - Mafia (https://agentserver.mafia77777.com)
 * - Mr. All In One (https://agentserver.mrallinone777.com)
 * - Noble (https://agentserver.noble777.com)
 * - Vegas Roll (https://backend.vegas-roll.com)
 *
 * Auth: POST /api/agent/login (form-data: username, password) -> Bearer JWT token
 * Player endpoints:
 * - GET  /api/player/playerList?limit=100&page=1
 * - POST /api/player/insertPlayer (form-data: username, nickname, password, money)
 * - GET  /api/player/getScore?id=<id>
 * - POST /api/player/playerRecharge (form-data: id, balance, remark)
 * - POST /api/player/playerWithdraw (form-data: id, balance, [winning], remark)
 */

import { ipv4Fetch } from '../lib/ipv4Fetch.js';

export const AGENT_JWT_PRESETS = {
  cashfrenzy: {
    name: 'Cash Frenzy',
    baseUrl: 'https://agentserver.cashfrenzy777.com',
  },
  cashmachine: {
    name: 'Cash Machine',
    baseUrl: 'https://agentserver.cashmachine777.com',
  },
  luckystars: {
    name: 'Lucky Stars',
    baseUrl: 'https://agent.luckystars.games',
  },
  mafia: {
    name: 'Mafia',
    baseUrl: 'https://agentserver.mafia77777.com',
  },
  mrallinone: {
    name: 'Mr. All In One',
    baseUrl: 'https://agentserver.mrallinone777.com',
  },
  noble: {
    name: 'Noble',
    baseUrl: 'https://agentserver.noble777.com',
  },
  vegasroll: {
    name: 'Vegas Roll',
    baseUrl: 'https://backend.vegas-roll.com',
  },
  gameroom: {
    name: 'Game Room 777',
    baseUrl: 'https://agentserver.gameroom777.com',
  },
  'game-room': {
    name: 'Game Room 777',
    baseUrl: 'https://agentserver.gameroom777.com',
  },
};

const tokenCache = new Map();

export function isGameroomProvider(apiConfig = {}) {
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  const base = String(apiConfig.baseUrl || '').toLowerCase();
  return provider === 'gameroom' || provider === 'game-room' || base.includes('gameroom777');
}

function resolveAgentJwtConfig(apiConfig = {}) {
  const provider = String(apiConfig.provider || '').toLowerCase().trim();
  const preset = AGENT_JWT_PRESETS[provider] || null;
  const label = preset?.name || 'Agent-JWT Game';

  const baseUrl = String(apiConfig.baseUrl || preset?.baseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  let username = String(apiConfig.agentId || apiConfig.username || '').trim();
  if (isGameroomProvider({ provider, baseUrl })) {
    username = username.toLowerCase();
  }
  const password = String(apiConfig.apiSecret || apiConfig.apiKey || '').trim();

  if (!baseUrl) {
    throw new Error(`${label} API Base URL is missing in Admin Panel → Games & APIs.`);
  }
  if (!username || !password) {
    throw new Error(
      `${label} credentials missing: set Agent Username & Agent Password in Admin Panel → Games & APIs.`
    );
  }
  return { baseUrl, username, password, provider, label };
}

export async function agentJwtLogin(apiConfig = {}, forceRefresh = false) {
  const { baseUrl, username, password, label } = resolveAgentJwtConfig(apiConfig);
  const cacheKey = `${baseUrl}::${username}::${password}`;
  const cached = tokenCache.get(cacheKey);

  // Use cached token if still valid for at least 60 more seconds
  if (!forceRefresh && cached && Date.now() < cached.expiresAtMs - 60000) {
    return { ...cached, baseUrl, username, label };
  }

  const form = new FormData();
  form.append('username', username);
  form.append('password', password);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await ipv4Fetch(`${baseUrl}/api/agent/login`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GameStrike-API/1.0',
      },
      body: form,
      signal: controller.signal,
    });
    const setCookieHeader = res.headers?.['set-cookie'];
    const cookieStr = Array.isArray(setCookieHeader)
      ? setCookieHeader.map((c) => String(c).split(';')[0]).join('; ')
      : setCookieHeader
        ? String(setCookieHeader).split(';')[0]
        : '';

    const json = await res.json().catch(() => null);
    if (!json) {
      throw new Error(`${label} login returned non-JSON (HTTP ${res.status})`);
    }
    const statusOk = Number(json.status_code ?? res.status) === 200;
    if (!statusOk || !json.data?.token) {
      throw new Error(`${label} login failed: ${json.message || `HTTP ${res.status}`}`);
    }

    const expiresSec = Number(json.data.expires_time || 0);
    const expiresMsRaw =
      expiresSec > 1e12 ? expiresSec : expiresSec > 1e9 ? expiresSec * 1000 : Date.now() + 5 * 60 * 1000;
    // Cap local cache TTL to 4 minutes in case single-session web logins invalidate older tokens
    const expiresAtMs = Math.min(expiresMsRaw, Date.now() + 4 * 60 * 1000);

    const rawTok = String(json.data.token || '').replace(/^Bearer\s+/i, '').trim();
    const session = {
      token: rawTok,
      cookie: cookieStr,
      money: String(json.data.money ?? '0'),
      userName: String(json.data.userName || username),
      loginKeys: Object.keys(json.data || {}),
      expiresAtMs,
    };
    tokenCache.set(cacheKey, session);
    return { ...session, baseUrl, username, label };
  } catch (err) {
    const causeCode = err?.cause?.code || err?.code || '';
    const causeMsg = err?.cause?.message || '';
    if (
      err.name === 'AbortError' ||
      causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
      causeCode === 'ETIMEDOUT'
    ) {
      throw new Error(
        `${label} login timed out (${baseUrl}) — check VPS IP whitelist or API Base URL.`
      );
    }
    if (causeCode || causeMsg) {
      throw new Error(
        `${label} network error (${causeCode || causeMsg}) — check VPS IP whitelist or API Base URL.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callAgentJwt(
  method,
  pathAndQuery,
  formFields = null,
  apiConfig = {},
  retry = 0,
  includeQueryParams = false,
  includeTokenQuery = false
) {
  const forceFreshLogin = retry === 1 || retry === 2;
  const session = await agentJwtLogin(apiConfig, forceFreshLogin);
  const { baseUrl, username, password } = resolveAgentJwtConfig(apiConfig);
  const cacheKey = `${baseUrl}::${username}::${password}`;

  const basePath = `${session.baseUrl}${pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`}`;
  let url = basePath;
  const extraQs = new URLSearchParams();
  if (includeTokenQuery || retry >= 2) {
    extraQs.set('token', session.token);
  }
  if (includeQueryParams && formFields && method !== 'GET') {
    for (const [k, v] of Object.entries(formFields)) {
      if (v !== undefined && v !== null) extraQs.set(k, String(v));
    }
  }
  const extraStr = extraQs.toString();
  if (extraStr) {
    url += (url.includes('?') ? '&' : '?') + extraStr;
  }

  const useRawAuthHeader = retry >= 3;
  const useUrlEncodedBody = retry >= 3;
  const options = {
    method,
    headers: {
      Authorization: useRawAuthHeader ? session.token : `Bearer ${session.token}`,
      'X-Token': session.token,
      Accept: 'application/json',
      'User-Agent': retry >= 2 ? 'PostmanRuntime/7.43.0' : 'GameStrike-API/1.0',
      ...(session.cookie ? { Cookie: session.cookie } : {}),
    },
  };

  if (formFields && method !== 'GET') {
    if (useUrlEncodedBody) {
      const qsBody = new URLSearchParams();
      for (const [k, v] of Object.entries(formFields)) {
        if (v !== undefined && v !== null) qsBody.set(k, String(v));
      }
      qsBody.set('token', session.token);
      options.headers['Content-Type'] = 'application/x-www-form-urlencoded';
      options.body = qsBody.toString();
    } else {
      const form = new FormData();
      for (const [k, v] of Object.entries(formFields)) {
        if (v !== undefined && v !== null) {
          form.append(k, String(v));
        }
      }
      if (includeTokenQuery || retry >= 2) {
        form.append('token', session.token);
      }
      options.body = form;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  options.signal = controller.signal;

  try {
    const res = await ipv4Fetch(url, options);
    const rawText = await res.text();
    let json = null;
    try {
      json = JSON.parse(rawText);
    } catch {
      json = null;
    }

    const msgText = String(json?.message || json?.msg || '');
    const isAuthError =
      res.status === 401 ||
      res.status === 403 ||
      Number(json?.status_code) === 401 ||
      Number(json?.status_code) === 403 ||
      Number(json?.status_code) === 410 ||
      /please login|login again|unauthenticated|token|expired|not logged/i.test(msgText);

    // Retry ladder on auth rejection: 1) fresh login, 2) canonical username + ?token/body token + Postman UA, 3) raw token + urlencoded
    if (isAuthError && retry < 3) {
      if (retry < 2) tokenCache.delete(cacheKey);
      const nextCfg =
        retry === 1 && session.userName && session.userName !== username
          ? { ...apiConfig, agentId: session.userName, username: session.userName }
          : retry === 1 && username !== username.toLowerCase()
            ? { ...apiConfig, agentId: username.toLowerCase(), username: username.toLowerCase() }
            : apiConfig;
      return callAgentJwt(
        method,
        pathAndQuery,
        formFields,
        nextCfg,
        retry + 1,
        includeQueryParams,
        retry >= 1 ? true : includeTokenQuery
      );
    }

    if (!json) {
      throw new Error(
        `${session.label} returned non-JSON (HTTP ${res.status}): ${rawText.slice(0, 120)}`
      );
    }

    const code = Number(json.status_code ?? (res.ok ? 200 : res.status));
    if (code !== 200 || Number(json.code) === 1) {
      const detail =
        json.message ||
        json.msg ||
        (json.errors ? Object.values(json.errors).flat().join(', ') : '') ||
        `${session.label} API error (status ${code})`;
      // Noble / select backends document query params alongside form-data on POST
      if (
        !isAuthError &&
        !includeQueryParams &&
        formFields &&
        method !== 'GET' &&
        (res.status === 400 || res.status === 422 || code === 400 || code === 422)
      ) {
        return callAgentJwt(
          method,
          pathAndQuery,
          formFields,
          apiConfig,
          retry,
          true,
          includeTokenQuery
        );
      }

      if (isAuthError) {
        let playerListProbe = 'skipped';
        if (!pathAndQuery.includes('playerList')) {
          try {
            const pRes = await ipv4Fetch(`${session.baseUrl}/api/player/playerList?limit=1&page=1`, {
              method: 'GET',
              headers: {
                Authorization: `Bearer ${session.token}`,
                Accept: 'application/json',
                'User-Agent': 'PostmanRuntime/7.43.0',
                ...(session.cookie ? { Cookie: session.cookie } : {}),
              },
            });
            const pJson = await pRes.json().catch(() => null);
            playerListProbe = `HTTP${pRes.status}/code=${pJson?.status_code ?? pJson?.code ?? '?'}`;
          } catch (probeErr) {
            playerListProbe = probeErr?.message || 'err';
          }
        }
        const tokType = session.token.startsWith('eyJ') ? `jwt(${session.token.length})` : `len(${session.token.length})`;
        throw new Error(
          `${detail} (HTTP ${res.status}, code=${json?.status_code ?? json?.code}, user=${session.userName}, tok=${tokType}, keys=${(session.loginKeys || []).join('/')}, playerList=${playerListProbe})`
        );
      }
      throw new Error(detail);
    }
    return json;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`${session.label} API request timed out.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function sanitizeAgentJwtAccount(rawAccount) {
  let clean = String(rawAccount || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (clean.length < 5) {
    clean = `gs${clean}`.padEnd(6, '0');
  }
  return clean.slice(0, 16);
}

export async function agentJwtFindPlayerByAccount(accountName, apiConfig = {}) {
  const target = String(accountName || '').trim().toLowerCase();
  if (!target) return null;

  const limit = 100;
  for (let page = 1; page <= 25; page += 1) {
    const res = await callAgentJwt(
      'GET',
      `/api/player/playerList?limit=${limit}&page=${page}`,
      null,
      apiConfig
    );
    const rows = Array.isArray(res.data) ? res.data : [];
    const match = rows.find((row) => {
      const acc = String(row.Account ?? row.account ?? row.username ?? '')
        .trim()
        .toLowerCase();
      return acc === target || String(row.id) === target;
    });
    if (match) return match;
    if (rows.length < limit) break;
  }
  return null;
}

export async function agentJwtResolvePlayerId(userIdOrAccount, apiConfig = {}) {
  const str = String(userIdOrAccount || '').trim();
  if (!str) throw new Error('Player ID or username is required.');
  if (/^\d+$/.test(str)) return str;

  const found = await agentJwtFindPlayerByAccount(str, apiConfig);
  if (!found?.id) {
    throw new Error(`Player "${str}" was not found in game store playerList.`);
  }
  return String(found.id);
}

async function gameroomInsertPlayer(formFields, apiConfig = {}) {
  const { baseUrl, username, password, label } = resolveAgentJwtConfig(apiConfig);
  const loginCandidates = [...new Set([username, username.toLowerCase(), 'gamestrike'].filter(Boolean))];

  let lastErr = null;
  for (const loginUser of loginCandidates) {
    const cfg = { ...apiConfig, agentId: loginUser, username: loginUser };
    const cacheKey = `${baseUrl}::${loginUser}::${password}`;
    tokenCache.delete(cacheKey);

    let session;
    try {
      session = await agentJwtLogin(cfg, true);
    } catch (err) {
      lastErr = err;
      continue;
    }

    const payloads = [
      {
        name: 'bearer+cookie+query+form',
        url: `${session.baseUrl}/api/player/insertPlayer?token=${encodeURIComponent(session.token)}`,
        headers: {
          Authorization: `Bearer ${session.token}`,
          'X-Token': session.token,
          Accept: 'application/json',
          'User-Agent': 'PostmanRuntime/7.43.0',
          ...(session.cookie ? { Cookie: session.cookie } : {}),
        },
        body: 'form',
      },
      {
        name: 'cookie+query+form',
        url: `${session.baseUrl}/api/player/insertPlayer?token=${encodeURIComponent(session.token)}`,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PostmanRuntime/7.43.0',
          ...(session.cookie ? { Cookie: session.cookie } : {}),
        },
        body: 'form',
      },
      {
        name: 'urlencoded+token',
        url: `${session.baseUrl}/api/player/insertPlayer`,
        headers: {
          Authorization: `Bearer ${session.token}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
          'User-Agent': 'PostmanRuntime/7.43.0',
          ...(session.cookie ? { Cookie: session.cookie } : {}),
        },
        body: 'urlencoded',
      },
    ];

    for (const attempt of payloads) {
      try {
        let body;
        if (attempt.body === 'urlencoded') {
          const qs = new URLSearchParams();
          for (const [k, v] of Object.entries(formFields)) {
            if (v !== undefined && v !== null) qs.set(k, String(v));
          }
          qs.set('token', session.token);
          body = qs.toString();
        } else {
          const form = new FormData();
          for (const [k, v] of Object.entries(formFields)) {
            if (v !== undefined && v !== null) form.append(k, String(v));
          }
          form.append('token', session.token);
          body = form;
        }

        const res = await ipv4Fetch(attempt.url, {
          method: 'POST',
          headers: attempt.headers,
          body,
        });
        const json = await res.json().catch(() => null);
        const code = Number(json?.status_code ?? res.status);
        if (code === 200 && Number(json?.code) !== 1) {
          return json;
        }
        lastErr = new Error(
          `${label} insertPlayer (${attempt.name}): ${json?.message || `HTTP ${res.status} code ${code}`}`
        );
      } catch (err) {
        lastErr = err;
      }
    }
  }

  throw (
    lastErr ||
    new Error(
      `${label}: insertPlayer failed with code 410. Balance works but player create is blocked — ask vendor to enable API player insert for agent "${username}" and close web store login sessions.`
    )
  );
}

export async function agentJwtAddUser({ account, nickname = '-', loginPwd }, apiConfig = {}) {
  const cleanAccount = sanitizeAgentJwtAccount(account);
  const pwd = String(loginPwd || '123456');
  const safeNick =
    String(nickname || '-')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 16) || '-';

  const formPayload = {
    username: cleanAccount,
    nickname: safeNick,
    password: pwd,
    money: '0',
  };

  const res = isGameroomProvider(apiConfig)
    ? await gameroomInsertPlayer(formPayload, apiConfig)
    : await callAgentJwt('POST', '/api/player/insertPlayer', formPayload, apiConfig);

  let playerId = res.data?.id ? String(res.data.id) : '';
  const createdAccount = String(res.data?.account || res.data?.username || cleanAccount);

  if (!playerId) {
    try {
      const found = await agentJwtFindPlayerByAccount(createdAccount, apiConfig);
      if (found?.id) playerId = String(found.id);
    } catch {
      // Non-fatal: playerId can be resolved later by account name
    }
  }

  return {
    accountName: createdAccount,
    userId: playerId || createdAccount,
    loginPwd: pwd,
  };
}

export async function agentJwtGetAgentBalance(apiConfig = {}) {
  const session = await agentJwtLogin(apiConfig, true);
  return { agentBalance: session.money };
}

export async function agentJwtGetPlayerBalance(userIdOrAccount, apiConfig = {}) {
  const playerId = await agentJwtResolvePlayerId(userIdOrAccount, apiConfig);
  const res = await callAgentJwt(
    'GET',
    `/api/player/getScore?id=${encodeURIComponent(playerId)}`,
    null,
    apiConfig
  );
  return {
    userId: playerId,
    username: res.data?.username || '',
    userBalance: Number(res.data?.balance ?? 0),
    isInGame: Boolean(res.data?.is_game),
    winning: res.data?.winning !== undefined ? Number(res.data.winning) : undefined,
  };
}

export async function agentJwtRecharge({ userIdOrAccount, amount, orderId }, apiConfig = {}) {
  const playerId = await agentJwtResolvePlayerId(userIdOrAccount, apiConfig);
  const cleanAmount = String(Number(amount));
  const res = await callAgentJwt(
    'POST',
    '/api/player/playerRecharge',
    {
      id: playerId,
      balance: cleanAmount,
      remark: String(orderId || 'GameStrike Load'),
    },
    apiConfig
  );
  return res.data;
}

export async function agentJwtWithdraw({ userIdOrAccount, amount, orderId }, apiConfig = {}) {
  const playerId = await agentJwtResolvePlayerId(userIdOrAccount, apiConfig);
  const cleanAmount = Number(amount);

  const body = {
    id: playerId,
    balance: String(cleanAmount),
    remark: String(orderId || 'GameStrike Redeem'),
  };

  // Noble supports/uses a `winning` deduction limit field on playerWithdraw
  const baseLower = String(apiConfig.baseUrl || '').toLowerCase();
  const providerLower = String(apiConfig.provider || '').toLowerCase();
  if (providerLower === 'noble' || baseLower.includes('noble777')) {
    try {
      const score = await agentJwtGetPlayerBalance(playerId, apiConfig);
      if (score.winning !== undefined) {
        body.winning = String(Math.max(0, Math.min(Number(score.winning || 0), cleanAmount)));
      }
    } catch {
      // Proceed without overriding winning if getScore fails
    }
  }

  const res = await callAgentJwt('POST', '/api/player/playerWithdraw', body, apiConfig);
  return res.data;
}
