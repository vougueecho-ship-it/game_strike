export type GameAuthMode = 'external-md5' | 'firekirin' | 'agent-jwt' | 'yolo' | 'fastapi' | 'manual';

export interface GameApiPreset {
  provider: string;
  authMode: GameAuthMode;
  name: string;
  slug: string;
  category: 'Hot' | 'Slots' | 'Fish Tables' | 'Sweeps';
  baseUrl: string;
  poster: string;
  downloadUrl: string;
  playerLink?: string;
  accentFrom: string;
  accentTo: string;
  idLabel: string;
  idPlaceholder: string;
  secretLabel: string;
  secretPlaceholder: string;
  helperText: string;
}

export const GAME_API_PRESETS: GameApiPreset[] = [
  {
    provider: 'juwa777',
    authMode: 'external-md5',
    name: 'Juwa 777',
    slug: 'juwa-777',
    category: 'Hot',
    baseUrl: 'https://external.juwa777.com',
    poster: '/games/juwa-official.png',
    downloadUrl: 'https://dl.juwa777.com',
    accentFrom: '#1D4ED8',
    accentTo: '#06B6D4',
    idLabel: 'Agent ID',
    idPlaceholder: 'e.g. 9993',
    secretLabel: 'API Secret Key (32-char MD5)',
    secretPlaceholder: 'e.g. c2d63a8f2459e65f8451fccf5b220a17',
    helperText: 'Juwa External MD5 protocol. Requires server IP whitelisted in Juwa Store Portal.',
  },
  {
    provider: 'juwa20',
    authMode: 'external-md5',
    name: 'Juwa 2.0',
    slug: 'juwa-2-0',
    category: 'Hot',
    baseUrl: 'https://apiinterface.juwa2.xin',
    poster: '/games/juwa-2-0-poster.jpg',
    downloadUrl: 'https://juwa2.com',
    accentFrom: '#7C3AED',
    accentTo: '#2563EB',
    idLabel: 'Agent ID',
    idPlaceholder: 'e.g. 9993',
    secretLabel: 'API Secret Key (32-char MD5)',
    secretPlaceholder: 'e.g. 92ff4c540b36b4b676b4d8da8d1cfda6',
    helperText: 'Juwa 2.0 External MD5 protocol. Requires server IP whitelisted in Juwa 2.0 Portal.',
  },
  {
    provider: 'gamevault999',
    authMode: 'external-md5',
    name: 'Game Vault 999',
    slug: 'game-vault-999',
    category: 'Slots',
    baseUrl: 'https://apius.gamevault999.com',
    poster: '/games/vault-bg.jpg',
    downloadUrl: 'https://download.gamevault999.com/',
    accentFrom: '#0F766E',
    accentTo: '#06B6D4',
    idLabel: 'Agent ID',
    idPlaceholder: 'e.g. 127471',
    secretLabel: 'API Secret Key (32-char MD5)',
    secretPlaceholder: '32-char secret from Game Vault store panel',
    helperText: 'Game Vault External MD5 protocol. Requires server IP whitelisted in Game Vault Portal.',
  },
  {
    provider: 'vegassweep',
    authMode: 'external-md5',
    name: 'Vegas Sweep',
    slug: 'vegas-sweep',
    category: 'Hot',
    baseUrl: 'https://apius.lasvegassweeps.com',
    poster: '/games/vegas-sweep-poster.jpg',
    downloadUrl: 'https://m.lasvegassweeps.com',
    accentFrom: '#B91C1C',
    accentTo: '#F59E0B',
    idLabel: 'Agent ID',
    idPlaceholder: 'e.g. 195608',
    secretLabel: 'API Secret Key (32-char MD5)',
    secretPlaceholder: '32-char secret from Vegas Sweep panel',
    helperText: 'Vegas Sweep External MD5 protocol. Requires server IP whitelisted in Store Portal.',
  },
  {
    provider: 'gameroom',
    authMode: 'agent-jwt',
    name: 'Game Room 777',
    slug: 'game-room',
    category: 'Hot',
    baseUrl: 'https://agentserver.gameroom777.com',
    poster: '/games/gameroom-poster.svg',
    downloadUrl: '',
    accentFrom: '#7C2D12',
    accentTo: '#F59E0B',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText:
      'Game Room Agent API — POST /api/agent/login + Bearer JWT + /api/player/insertPlayer. Use lowercase agent username. Close other agent logins (web/app) if you see code 410.',
  },
  {
    provider: 'milkyway',
    authMode: 'firekirin',
    name: 'Milky Way',
    slug: 'milky-way',
    category: 'Hot',
    baseUrl: 'https://milkywayapp.xyz:8033',
    poster: '/games/milky-way-poster.svg',
    downloadUrl: 'https://milkywayapp.xyz',
    playerLink: 'https://play.milkywayapp.xyz',
    accentFrom: '#4C1D95',
    accentTo: '#A78BFA',
    idLabel: 'Agent Name (Store Username)',
    idPlaceholder: 'e.g. agent01',
    secretLabel: 'Agent Login Password',
    secretPlaceholder: 'Plain agent password (MD5 on login)',
    helperText:
      'MW Terminal API v1.2.3 — POST https://milkywayapp.xyz:8033/ws/service.ashx (port 8033, not 8034). Own agent credentials — not Fire Kirin/Panda. Plain agent password here (MD5 on login). Whitelist VPS IP separately.',
  },
  {
    provider: 'pandamaster',
    authMode: 'firekirin',
    name: 'Panda Master',
    slug: 'panda-master',
    category: 'Fish Tables',
    baseUrl: 'https://pandamaster.vip:8034',
    poster: '/games/panda-master-poster.svg',
    downloadUrl: 'https://pandamaster.vip',
    playerLink: 'https://play.pandamaster.vip',
    accentFrom: '#166534',
    accentTo: '#F472B6',
    idLabel: 'Agent Name (Store Username)',
    idPlaceholder: 'e.g. agent01',
    secretLabel: 'Agent Login Password',
    secretPlaceholder: 'Plain agent password (MD5 on login)',
    helperText:
      'PM Game API v1.0 (2026/12/2) — POST https://pandamaster.vip:8034/ws/service.ashx. Uses its own agent login (not Fire Kirin). Whitelist VPS IP with Panda Master vendor separately from Fire Kirin.',
  },
  {
    provider: 'orionstars',
    authMode: 'firekirin',
    name: 'Orion Stars',
    slug: 'orion-stars',
    category: 'Hot',
    baseUrl: 'https://orionstars.vip:8033',
    poster: '/games/orion-stars-poster.svg',
    downloadUrl: 'https://orionstars.vip',
    playerLink: 'https://play.orionstars.vip',
    accentFrom: '#1E3A8A',
    accentTo: '#F59E0B',
    idLabel: 'Agent Name (Store Username)',
    idPlaceholder: 'e.g. agent01',
    secretLabel: 'Agent Login Password',
    secretPlaceholder: 'Plain agent password (MD5 on login)',
    helperText:
      'OS Terminal API v1.2.6 — /ws/service.ashx. Base URL must use port :8033 (not :8833). Whitelist VPS IP 2.25.218.82.',
  },
  {
    provider: 'firekirin',
    authMode: 'firekirin',
    name: 'Fire Kirin',
    slug: 'fire-kirin',
    category: 'Fish Tables',
    baseUrl: 'https://firekirin.xyz:8034',
    poster: '/games/fire-kirin-poster.jpg',
    downloadUrl: 'https://play.firekirin.xyz',
    playerLink: 'https://play.firekirin.xyz',
    accentFrom: '#EA580C',
    accentTo: '#06B6D4',
    idLabel: 'Agent Name (Store Username)',
    idPlaceholder: 'e.g. agent01',
    secretLabel: 'Agent Login Password',
    secretPlaceholder: 'Plain agent password (auto-hashed to MD5 on login)',
    helperText:
      'FK Game API 260828 — POST https://firekirin.xyz:8034/ws/service.ashx (agentLogin → signed registerUser/recharge/redeem/queryInfo). Agent password is plain text here (MD5 on login). Whitelist your VPS IP with the vendor if you get HTTP 403.',
  },
  {
    provider: 'cashfrenzy',
    authMode: 'agent-jwt',
    name: 'Cash Frenzy',
    slug: 'cash-frenzy',
    category: 'Slots',
    baseUrl: 'https://agentserver.cashfrenzy777.com',
    poster: '/games/cash-frenzy-poster.jpg',
    downloadUrl: '',
    accentFrom: '#15803D',
    accentTo: '#F59E0B',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Cash Frenzy Agent API (/api/agent/login + Bearer JWT). Supports player creation, balance, recharge & withdraw.',
  },
  {
    provider: 'cashmachine',
    authMode: 'agent-jwt',
    name: 'Cash Machine',
    slug: 'cash-machine',
    category: 'Slots',
    baseUrl: 'https://agentserver.cashmachine777.com',
    poster: '/games/cash-machine-poster.jpg',
    downloadUrl: '',
    accentFrom: '#059669',
    accentTo: '#34D399',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Cash Machine Agent API (/api/agent/login + Bearer JWT).',
  },
  {
    provider: 'luckystars',
    authMode: 'agent-jwt',
    name: 'Lucky Stars',
    slug: 'lucky-stars',
    category: 'Sweeps',
    baseUrl: 'https://agent.luckystars.games',
    poster: '/games/lucky-stars-poster.jpg',
    downloadUrl: '',
    accentFrom: '#1D4ED8',
    accentTo: '#FBBF24',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Lucky Stars Agent API (/api/agent/login + Bearer JWT).',
  },
  {
    provider: 'mafia',
    authMode: 'agent-jwt',
    name: 'Mafia 777',
    slug: 'mafia',
    category: 'Hot',
    baseUrl: 'https://agentserver.mafia77777.com',
    poster: '/games/mafia-poster.jpg',
    downloadUrl: '',
    accentFrom: '#991B1B',
    accentTo: '#D97706',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Mafia 777 Agent API (/api/agent/login + Bearer JWT).',
  },
  {
    provider: 'mrallinone',
    authMode: 'agent-jwt',
    name: 'Mr. All In One',
    slug: 'mr-all-in-one',
    category: 'Hot',
    baseUrl: 'https://agentserver.mrallinone777.com',
    poster: '/games/mr-all-in-one-poster.jpg',
    downloadUrl: '',
    accentFrom: '#1E40AF',
    accentTo: '#F59E0B',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Mr. All In One Agent API (/api/agent/login + Bearer JWT).',
  },
  {
    provider: 'noble',
    authMode: 'agent-jwt',
    name: 'Noble 777',
    slug: 'noble',
    category: 'Sweeps',
    baseUrl: 'https://agentserver.noble777.com',
    poster: '/games/noble-poster.jpg',
    downloadUrl: '',
    accentFrom: '#6D28D9',
    accentTo: '#F59E0B',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Noble 777 Agent API (/api/agent/login + Bearer JWT, includes winning-limit aware cashout).',
  },
  {
    provider: 'vegasroll',
    authMode: 'agent-jwt',
    name: 'Vegas Roll',
    slug: 'vegas-roll',
    category: 'Slots',
    baseUrl: 'https://backend.vegas-roll.com',
    poster: '/games/vegas-roll-poster.jpg',
    downloadUrl: '',
    accentFrom: '#B91C1C',
    accentTo: '#F59E0B',
    idLabel: 'Agent Username',
    idPlaceholder: 'e.g. aa444',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store agent login password',
    helperText: 'Vegas Roll Agent API (/api/agent/login + Bearer JWT).',
  },
  {
    provider: 'yolo',
    authMode: 'yolo',
    name: 'YOLO 777',
    slug: 'yolo-777',
    category: 'Hot',
    baseUrl: 'https://agent.yolo777.game/api',
    poster: '/games/yolo-poster.jpg',
    downloadUrl: 'https://h5.yolo777.game',
    playerLink: 'https://h5.yolo777.game',
    accentFrom: '#EC4899',
    accentTo: '#F59E0B',
    idLabel: 'Store Username',
    idPlaceholder: 'e.g. mystore123',
    secretLabel: 'Store Password',
    secretPlaceholder: 'Store operator login password',
    helperText: 'YOLO Store API (Sanctum Bearer via POST /login query params). Supports player create, balance, recharge, redeem, password reset & kick offline.',
  },
  {
    provider: 'estar',
    authMode: 'fastapi',
    name: 'E-Star',
    slug: 'e-star',
    category: 'Slots',
    baseUrl: 'https://papi.estar88.club',
    poster: '/games/e-star-poster.jpg',
    downloadUrl: 'https://papi.estar88.club',
    playerLink: 'https://papi.estar88.club',
    accentFrom: '#10B981',
    accentTo: '#38BDF8',
    idLabel: 'App ID (appid)',
    idPlaceholder: 'e.g. n9aMGWVhVxlG7pq7bd',
    secretLabel: 'App Secret (appsecret)',
    secretPlaceholder: 'FastApi App Secret for MD5 signature',
    helperText: 'FastApi Protocol (/fast/user/* with App ID + App Secret MD5 signature). Whitelist VPS IP (2.25.218.82) in E-Star backend.',
  },
  {
    provider: 'ultrathunder',
    authMode: 'fastapi',
    name: 'Ultra Thunder',
    slug: 'ultra-thunder',
    category: 'Hot',
    baseUrl: 'https://www.ultrathunder.mobi',
    poster: '/games/ultra-thunder-poster.jpg',
    downloadUrl: 'https://www.ultrathunder.mobi',
    playerLink: 'https://www.ultrathunder.mobi',
    accentFrom: '#3B82F6',
    accentTo: '#FACC15',
    idLabel: 'App ID (appid)',
    idPlaceholder: 'e.g. i37K0piyVvUF65_5f2',
    secretLabel: 'App Secret (appsecret)',
    secretPlaceholder: 'FastApi App Secret for MD5 signature',
    helperText: 'FastApi Protocol (/fast/user/* with App ID + App Secret MD5 signature). Whitelist VPS IP (2.25.218.82) in Ultra Thunder backend.',
  },
  {
    provider: 'dragonfury',
    authMode: 'fastapi',
    name: 'Dragon Fury',
    slug: 'dragon-fury',
    category: 'Fish Tables',
    baseUrl: 'https://www.dragonfury.club',
    poster: '/games/dragon-fury-poster.jpg',
    downloadUrl: 'https://www.dragonfury.club',
    playerLink: 'https://www.dragonfury.club',
    accentFrom: '#EF4444',
    accentTo: '#F59E0B',
    idLabel: 'App ID (appid)',
    idPlaceholder: 'e.g. O4cE5QYsknqBtu4236',
    secretLabel: 'App Secret (appsecret)',
    secretPlaceholder: 'FastApi App Secret for MD5 signature',
    helperText: 'FastApi Protocol (/fast/user/* with App ID + App Secret MD5 signature). Whitelist VPS IP (2.25.218.82) in Dragon Fury backend.',
  },
];

export const GENERIC_PROTOCOLS: Array<{
  provider: string;
  label: string;
  authMode: GameAuthMode;
  idLabel: string;
  idPlaceholder: string;
  secretLabel: string;
  secretPlaceholder: string;
  helperText: string;
}> = [
  {
    provider: 'fastapi',
    label: 'Generic FastApi MD5 Protocol (/fast/user/*)',
    authMode: 'fastapi',
    idLabel: 'App ID (appid)',
    idPlaceholder: 'FastApi App ID',
    secretLabel: 'App Secret (appsecret)',
    secretPlaceholder: 'FastApi App Secret',
    helperText: 'Compatible with E-Star, Ultra Thunder, Dragon Fury, and other FastApi (/fast/user/*) game platforms.',
  },
  {
    provider: 'agent-jwt',
    label: 'Generic Agent-JWT Bearer Protocol (/api/agent/login)',
    authMode: 'agent-jwt',
    idLabel: 'Agent Username',
    idPlaceholder: 'Store username',
    secretLabel: 'Agent Password',
    secretPlaceholder: 'Store password',
    helperText:
      'Compatible with Game Room, Cash Frenzy, Cash Machine, Lucky Stars, Mafia, Mr. All In One, Noble, and Vegas Roll style backends.',
  },
  {
    provider: 'firekirin',
    label: 'Generic Terminal .ashx Protocol (MW / Orion — not FK/PM)',
    authMode: 'firekirin',
    idLabel: 'Agent Name (Store Username)',
    idPlaceholder: 'e.g. agent01',
    secretLabel: 'Agent Login Password',
    secretPlaceholder: 'Plain agent password',
    helperText:
      'Milky Way / Orion only — use dedicated Fire Kirin or Panda Master presets for those vendors (separate agents & whitelists).',
  },
  {
    provider: 'external-md5',
    label: 'Generic Juwa-Family MD5 Protocol (/api/external/*)',
    authMode: 'external-md5',
    idLabel: 'Agent ID',
    idPlaceholder: 'Numeric agent_id',
    secretLabel: 'API Secret Key (32-char MD5)',
    secretPlaceholder: '32-char MD5 secret key',
    helperText: 'Compatible with Juwa / Game Vault / Vegas Sweep external MD5 backends.',
  },
  {
    provider: 'manual',
    label: 'Manual Game (Admin Cashier Queue — No API)',
    authMode: 'manual',
    idLabel: 'Optional Reference ID',
    idPlaceholder: 'Optional',
    secretLabel: 'Optional Note / Key',
    secretPlaceholder: 'Not required for manual games',
    helperText: 'Manual mode: players can request Game IDs, deposits, and cashouts, and Admins process them manually from Cashier Queue.',
  },
];

export function resolvePresetForGame(game: any): {
  provider: string;
  authMode: GameAuthMode;
  idLabel: string;
  idPlaceholder: string;
  secretLabel: string;
  secretPlaceholder: string;
  helperText: string;
  poster?: string;
} {
  const provider = String(game?.apiConfig?.provider || '').toLowerCase().trim();
  const slug = String(game?.slug || '').toLowerCase().trim();
  const name = String(game?.name || '').toLowerCase().trim();
  const baseUrl = String(game?.apiConfig?.baseUrl || '').toLowerCase().trim();

  const explicitGeneric = GENERIC_PROTOCOLS.find((g) => g.provider === provider);
  const preset = explicitGeneric
    ? undefined
    : GAME_API_PRESETS.find((p) => p.provider === provider) ||
      GAME_API_PRESETS.find((p) => slug && p.slug === slug) ||
      GAME_API_PRESETS.find((p) => {
        if (!baseUrl || !p.baseUrl) return false;
        try {
          return baseUrl.includes(new URL(p.baseUrl).hostname);
        } catch {
          return false;
        }
      }) ||
      GAME_API_PRESETS.find(
        (p) => name && name.includes(p.name.toLowerCase().replace(' 777', '').replace(' 999', ''))
      );

  if (preset) return preset;

  const generic =
    explicitGeneric ||
    GENERIC_PROTOCOLS.find((g) => g.authMode === (game?.apiConfig?.isConnected === false ? 'manual' : 'agent-jwt')) ||
    GENERIC_PROTOCOLS[0];

  return {
    provider: generic.provider,
    authMode: generic.authMode,
    idLabel: generic.idLabel,
    idPlaceholder: generic.idPlaceholder,
    secretLabel: generic.secretLabel,
    secretPlaceholder: generic.secretPlaceholder,
    helperText: generic.helperText,
  };
}
