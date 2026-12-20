import {
  juwaAddUser,
  juwaForcePlayerOffline,
  juwaGetAgentBalance,
  juwaGetPlayerBalance,
  juwaRecharge,
  juwaResetPassword,
  juwaWithdraw,
} from './juwaService.js';
import {
  fireKirinAddUser,
  fireKirinGetAgentBalance,
  fireKirinGetPlayerBalance,
  fireKirinRecharge,
  fireKirinResetPassword,
  fireKirinWithdraw,
} from './fireKirinService.js';
import {
  agentJwtAddUser,
  agentJwtGetAgentBalance,
  agentJwtGetPlayerBalance,
  agentJwtRecharge,
  agentJwtWithdraw,
} from './agentJwtGameService.js';
import {
  yoloAddUser,
  yoloForcePlayerOffline,
  yoloGetAgentBalance,
  yoloGetPlayerBalance,
  yoloRecharge,
  yoloResetPassword,
  yoloWithdraw,
} from './yoloService.js';
import {
  fastApiAddUser,
  fastApiGetAgentBalance,
  fastApiGetPlayerBalance,
  fastApiRecharge,
  fastApiResetPassword,
  fastApiWithdraw,
} from './fastApiService.js';

const FASTAPI_PROVIDERS = new Set([
  'fastapi',
  'estar',
  'e-star',
  'egames',
  'ultrathunder',
  'ultra-thunder',
  'dragonfury',
  'dragon-fury',
]);

const AGENT_JWT_PROVIDERS = new Set([
  'agent-jwt',
  'cashfrenzy',
  'cashmachine',
  'luckystars',
  'mafia',
  'mrallinone',
  'noble',
  'vegasroll',
  'gameroom',
  'game-room',
]);

function usesFastApiProtocol(game) {
  const provider = String(game?.apiConfig?.provider || '').toLowerCase().trim();
  const slug = String(game?.slug || '').toLowerCase();
  const name = String(game?.name || '').toLowerCase();
  const base = String(game?.apiConfig?.baseUrl || '').toLowerCase();
  return (
    FASTAPI_PROVIDERS.has(provider) ||
    slug === 'e-star' ||
    slug === 'estar' ||
    slug === 'ultra-thunder' ||
    slug === 'ultrathunder' ||
    slug === 'dragon-fury' ||
    slug === 'dragonfury' ||
    name.includes('e-star') ||
    name.includes('estar') ||
    name.includes('ultra thunder') ||
    name.includes('dragon fury') ||
    base.includes('estar88') ||
    base.includes('ultrathunder') ||
    base.includes('dragonfury')
  );
}

function usesYoloProtocol(game) {
  const provider = String(game?.apiConfig?.provider || '').toLowerCase().trim();
  const slug = String(game?.slug || '').toLowerCase();
  const name = String(game?.name || '').toLowerCase();
  const base = String(game?.apiConfig?.baseUrl || '').toLowerCase();
  return (
    provider === 'yolo' ||
    provider === 'yolo777' ||
    provider === 'yolo-777' ||
    slug === 'yolo-777' ||
    slug === 'yolo' ||
    name.includes('yolo') ||
    base.includes('yolo777')
  );
}

const TERMINAL_ASHX_PROVIDERS = new Set([
  'firekirin',
  'fire-kirin',
  'milkyway',
  'milky-way',
  'pandamaster',
  'panda-master',
  'orionstars',
  'orion-star',
]);

function usesFireKirinProtocol(game) {
  const provider = String(game?.apiConfig?.provider || '').toLowerCase().trim();
  const slug = String(game?.slug || '').toLowerCase();
  const name = String(game?.name || '').toLowerCase();
  const base = String(game?.apiConfig?.baseUrl || '').toLowerCase();
  return (
    TERMINAL_ASHX_PROVIDERS.has(provider) ||
    slug === 'fire-kirin' ||
    slug === 'milky-way' ||
    slug === 'panda-master' ||
    slug === 'orion-stars' ||
    name.includes('fire kirin') ||
    name.includes('firekirin') ||
    name.includes('milky way') ||
    name.includes('milkyway') ||
    name.includes('panda master') ||
    name.includes('pandamaster') ||
    name.includes('orion star') ||
    name.includes('orionstars') ||
    base.includes('firekirin') ||
    base.includes('milkywayapp') ||
    base.includes('pandamaster') ||
    base.includes('orionstars')
  );
}

function usesAgentJwtProtocol(game) {
  const provider = String(game?.apiConfig?.provider || '').toLowerCase().trim();
  const slug = String(game?.slug || '').toLowerCase();
  const name = String(game?.name || '').toLowerCase();
  const base = String(game?.apiConfig?.baseUrl || '').toLowerCase();
  return (
    AGENT_JWT_PROVIDERS.has(provider) ||
    base.includes('cashfrenzy') ||
    base.includes('cashmachine') ||
    base.includes('luckystars') ||
    base.includes('mafia77777') ||
    base.includes('mrallinone') ||
    base.includes('noble777') ||
    base.includes('vegas-roll') ||
    slug === 'cash-frenzy' ||
    slug === 'cash-machine' ||
    slug === 'lucky-stars' ||
    slug === 'mafia' ||
    slug === 'mr-all-in-one' ||
    slug === 'noble' ||
    slug === 'vegas-roll' ||
    slug === 'game-room' ||
    provider === 'gameroom' ||
    base.includes('gameroom777') ||
    name.includes('game room') ||
    name.includes('gameroom') ||
    name.includes('cash frenzy') ||
    name.includes('cash machine') ||
    name.includes('lucky stars') ||
    name.includes('mafia') ||
    name.includes('all in one') ||
    name.includes('noble') ||
    name.includes('vegas roll')
  );
}

function usesExternalMd5Protocol(game) {
  if (
    usesFastApiProtocol(game) ||
    usesYoloProtocol(game) ||
    usesFireKirinProtocol(game) ||
    usesAgentJwtProtocol(game)
  ) {
    return false;
  }
  const provider = String(game?.apiConfig?.provider || '').toLowerCase().trim();
  const slug = String(game?.slug || '').toLowerCase();
  const name = String(game?.name || '').toLowerCase();
  const base = String(game?.apiConfig?.baseUrl || '').toLowerCase();
  return (
    provider === 'juwa777' ||
    provider === 'juwa20' ||
    provider === 'juwa2' ||
    provider === 'gamevault999' ||
    provider === 'vegassweep' ||
    provider === 'vegas_sweep' ||
    provider === 'vegas-sweep' ||
    provider === 'external-md5' ||
    slug === 'juwa-777' ||
    slug === 'juwa-2-0' ||
    slug === 'game-vault-999' ||
    slug === 'vegas-sweep' ||
    name.includes('juwa') ||
    name.includes('vault') ||
    name.includes('vegas sweep') ||
    base.includes('lasvegassweeps') ||
    base.includes('juwa777') ||
    base.includes('juwa2') ||
    base.includes('gamevault999')
  );
}

/**
 * Unified Pluggable Game API Adapter
 * Supports:
 * 1. Juwa / Game Vault / Vegas Sweep (MD5 + multipart/form-data External API)
 * 2. Fire Kirin (.ashx + MD5 agentLogin/sign API)
 * 3. Agent-JWT Bearer API (Cash Frenzy, Cash Machine, Lucky Stars, Mafia, Mr. All In One, Noble, Vegas Roll)
 */
export async function createGameAccount(game, user) {
  const cfg = game?.apiConfig || {};
  const cleanBase =
    String(user?.username || user?.name || 'ply')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 5) || 'ply';
  const account = `gs${cleanBase}${Math.floor(1000 + Math.random() * 8999)}`;
  const loginPwd = `Gs${Math.floor(100000 + Math.random() * 899999)}`;

  if (usesFastApiProtocol(game)) {
    const created = await fastApiAddUser({ account, loginPwd }, cfg);
    return {
      mode: `${cfg.provider || 'fastapi'}-live`,
      loginId: created.accountName,
      playerUserId: created.userId,
      tempPass: created.loginPwd,
      externalRef: created.userId,
    };
  }

  if (usesYoloProtocol(game)) {
    const created = await yoloAddUser({ account, loginPwd }, cfg);
    return {
      mode: 'yolo-live',
      loginId: created.accountName,
      playerUserId: created.userId,
      tempPass: created.loginPwd,
      externalRef: created.userId,
    };
  }

  if (usesFireKirinProtocol(game)) {
    const created = await fireKirinAddUser({ account, loginPwd }, cfg);
    return {
      mode: 'firekirin-live',
      loginId: created.accountName,
      playerUserId: created.userId,
      tempPass: created.loginPwd,
      externalRef: created.userId,
    };
  }

  if (usesAgentJwtProtocol(game)) {
    const created = await agentJwtAddUser(
      { account, nickname: user?.name || '-', loginPwd },
      cfg
    );
    return {
      mode: `${cfg.provider || 'agent-jwt'}-live`,
      loginId: created.accountName,
      playerUserId: created.userId,
      tempPass: created.loginPwd,
      externalRef: created.userId,
    };
  }

  if (usesExternalMd5Protocol(game)) {
    const created = await juwaAddUser({ account, loginPwd }, cfg);
    return {
      mode: `${cfg.provider || 'external'}-live`,
      loginId: created.accountName,
      playerUserId: created.userId,
      tempPass: created.loginPwd,
      externalRef: created.userId,
    };
  }

  if (cfg.isConnected && cfg.baseUrl) {
    const response = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/accounts/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': cfg.apiKey || '',
        Authorization: cfg.apiSecret ? `Bearer ${cfg.apiSecret}` : '',
      },
      body: JSON.stringify({
        agentId: cfg.agentId,
        gameSlug: game.slug,
        playerCode: user.playerCode,
        playerName: user.name,
      }),
    });
    if (response.ok) {
      const data = await response.json();
      return {
        mode: 'live-api',
        loginId: data.loginId || data.username,
        tempPass: data.password || data.tempPass,
        externalRef: data.referenceId || data.id || '',
      };
    }
  }

  throw new Error(`Game API is not configured yet for ${game?.name || 'this game'}.`);
}

export async function loadGameCredits(game, loginIdOrUserId, amount, orderId = `GS${Date.now()}`) {
  const cfg = game?.apiConfig || {};

  if (usesFastApiProtocol(game)) {
    const data = await fastApiRecharge({ userIdOrAccount: loginIdOrUserId, amount }, cfg);
    return { mode: `${cfg.provider || 'fastapi'}-live`, ...data };
  }

  if (usesYoloProtocol(game)) {
    const data = await yoloRecharge({ userIdOrAccount: loginIdOrUserId, amount, orderId }, cfg);
    return { mode: 'yolo-live', ...data };
  }

  if (usesFireKirinProtocol(game)) {
    const data = await fireKirinRecharge({ userIdOrAccount: loginIdOrUserId, amount }, cfg);
    return { mode: 'firekirin-live', ...data };
  }

  if (usesAgentJwtProtocol(game)) {
    const data = await agentJwtRecharge(
      { userIdOrAccount: loginIdOrUserId, amount, orderId },
      cfg
    );
    return { mode: `${cfg.provider || 'agent-jwt'}-live`, ...data };
  }

  if (usesExternalMd5Protocol(game)) {
    const data = await juwaRecharge(
      { userIdOrAccount: loginIdOrUserId, amount, orderId },
      cfg
    );
    return { mode: 'juwa777-live', ...data };
  }

  if (cfg.isConnected && cfg.baseUrl) {
    const response = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/credits/load`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': cfg.apiKey || '',
        Authorization: cfg.apiSecret ? `Bearer ${cfg.apiSecret}` : '',
      },
      body: JSON.stringify({ agentId: cfg.agentId, loginId: loginIdOrUserId, amount, orderId }),
    });
    if (response.ok) return { mode: 'live-api', ...(await response.json()) };
  }

  return { mode: 'manual', status: 'pending-admin', loginId: loginIdOrUserId, amount };
}

export async function redeemGameCredits(game, loginIdOrUserId, amount, orderId = `WD${Date.now()}`) {
  const cfg = game?.apiConfig || {};

  if (usesFastApiProtocol(game)) {
    const data = await fastApiWithdraw({ userIdOrAccount: loginIdOrUserId, amount }, cfg);
    return { mode: `${cfg.provider || 'fastapi'}-live`, ...data };
  }

  if (usesYoloProtocol(game)) {
    const data = await yoloWithdraw({ userIdOrAccount: loginIdOrUserId, amount, orderId }, cfg);
    return { mode: 'yolo-live', ...data };
  }

  if (usesFireKirinProtocol(game)) {
    const data = await fireKirinWithdraw({ userIdOrAccount: loginIdOrUserId, amount }, cfg);
    return { mode: 'firekirin-live', ...data };
  }

  if (usesAgentJwtProtocol(game)) {
    const data = await agentJwtWithdraw(
      { userIdOrAccount: loginIdOrUserId, amount, orderId },
      cfg
    );
    return { mode: `${cfg.provider || 'agent-jwt'}-live`, ...data };
  }

  if (usesExternalMd5Protocol(game)) {
    const data = await juwaWithdraw(
      { userIdOrAccount: loginIdOrUserId, amount, orderId },
      cfg
    );
    return { mode: 'juwa777-live', ...data };
  }

  if (cfg.isConnected && cfg.baseUrl) {
    const response = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/credits/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': cfg.apiKey || '',
        Authorization: cfg.apiSecret ? `Bearer ${cfg.apiSecret}` : '',
      },
      body: JSON.stringify({ agentId: cfg.agentId, loginId: loginIdOrUserId, amount, orderId }),
    });
    if (response.ok) return { mode: 'live-api', ...(await response.json()) };
  }

  return { mode: 'manual', status: 'pending-admin', loginId: loginIdOrUserId, amount };
}

export async function resetGamePassword(game, loginIdOrUserId, newPassword) {
  const cfg = game?.apiConfig || {};
  if (usesFastApiProtocol(game)) {
    return fastApiResetPassword({ userIdOrAccount: loginIdOrUserId, newPassword }, cfg);
  }
  if (usesYoloProtocol(game)) {
    return yoloResetPassword({ userIdOrAccount: loginIdOrUserId, newPassword }, cfg);
  }

  if (usesFireKirinProtocol(game)) {
    return fireKirinResetPassword({ userIdOrAccount: loginIdOrUserId, newPassword }, cfg);
  }
  if (usesExternalMd5Protocol(game)) {
    return juwaResetPassword({ userIdOrAccount: loginIdOrUserId, newPassword }, cfg);
  }
  throw new Error(`Password reset API not provided for ${game?.name || 'this game'}.`);
}

export async function getGamePlayerBalance(game, loginIdOrUserId) {
  const cfg = game?.apiConfig || {};
  if (usesFastApiProtocol(game)) {
    return fastApiGetPlayerBalance(loginIdOrUserId, cfg);
  }
  if (usesYoloProtocol(game)) {
    return yoloGetPlayerBalance(loginIdOrUserId, cfg);
  }

  if (usesFireKirinProtocol(game)) {
    return fireKirinGetPlayerBalance(loginIdOrUserId, cfg);
  }
  if (usesAgentJwtProtocol(game)) {
    return agentJwtGetPlayerBalance(loginIdOrUserId, cfg);
  }
  if (usesExternalMd5Protocol(game)) {
    return juwaGetPlayerBalance(loginIdOrUserId, cfg);
  }
  throw new Error(`Balance API not configured for ${game?.name || 'this game'}.`);
}

export async function getGameAgentBalance(game) {
  const cfg = game?.apiConfig || {};
  if (usesFastApiProtocol(game)) {
    return fastApiGetAgentBalance(cfg);
  }
  if (usesYoloProtocol(game)) {
    return yoloGetAgentBalance(cfg);
  }

  if (usesFireKirinProtocol(game)) {
    return fireKirinGetAgentBalance(cfg);
  }
  if (usesAgentJwtProtocol(game)) {
    return agentJwtGetAgentBalance(cfg);
  }
  if (usesExternalMd5Protocol(game)) {
    return juwaGetAgentBalance(cfg);
  }
  throw new Error(`Agent balance API not configured for ${game?.name || 'this game'}.`);
}

export async function forceGamePlayerOffline(game, loginIdOrUserId) {
  const cfg = game?.apiConfig || {};
  if (usesYoloProtocol(game)) {
    return yoloForcePlayerOffline(loginIdOrUserId, cfg);
  }
  if (usesExternalMd5Protocol(game)) {
    return juwaForcePlayerOffline(loginIdOrUserId, cfg);
  }
  throw new Error(
    `Force offline API is only for Juwa/Vault/YOLO games. For ${game?.name || 'this game'}, ask the player to exit to the game lobby.`
  );
}
