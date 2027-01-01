import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  Gamepad2,
  ImagePlus,
  Landmark,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Pencil,
  Plug,
  Power,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Users,
  Sun,
  Ticket,
  Trash2,
  XCircle,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { apiFetch, createRealtimeSocket, enableLockScreenPush } from '../services/api';
import { gamePosterUrl } from '../utils/gamePosterUrl';
import { prepareGamePosterDataUrl } from '../utils/prepareGamePosterDataUrl';
import { ChatMessageText } from './ChatMessageText';
import { PlayerCountryFlag } from './PlayerCountryFlag';
import {
  GAME_API_PRESETS,
  GENERIC_PROTOCOLS,
  GameApiPreset,
  resolvePresetForGame,
} from '../data/gameApiPresets';

interface AdminSuiteProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onBackToPlayerApp: () => void;
}

type AdminTab = 'analytics' | 'accounts' | 'inbox' | 'tickets' | 'games' | 'gateways' | 'rules' | 'push';

const ADMIN_TOKEN_KEY = 'gamestrike_admin_token_v1';

function terminalVendorTag(provider: string, authMode: string) {
  const p = String(provider || '').toLowerCase();
  if (p === 'firekirin') return 'FK';
  if (p === 'pandamaster') return 'PM';
  if (p === 'milkyway') return 'MW';
  if (p === 'orionstars') return 'OS';
  if (authMode === 'agent-jwt') return 'JWT';
  if (authMode === 'yolo') return 'YOLO';
  if (authMode === 'fastapi') return 'FAST';
  if (authMode === 'firekirin') return 'TERM';
  if (authMode === 'external-md5') return 'MD5';
  return authMode.toUpperCase();
}

export const AdminSuite: React.FC<AdminSuiteProps> = ({
  darkMode,
  onToggleTheme,
  onBackToPlayerApp,
}) => {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(ADMIN_TOKEN_KEY)
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [agentBalances, setAgentBalances] = useState<Record<string, string>>({});
  /** Last live API probe per game slug (Store Bal / test connection). */
  const [agentLiveCheck, setAgentLiveCheck] = useState<Record<string, 'ok' | 'fail'>>({});
  const [playerBalLookup, setPlayerBalLookup] = useState<Record<string, string>>({});
  const [dbMode, setDbMode] = useState('Connecting...');
  const [players, setPlayers] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [games, setGames] = useState<any[]>([]);
  const [gateways, setGateways] = useState<any[]>([]);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [accountsSharedIpOnly, setAccountsSharedIpOnly] = useState(false);
  const [playerMessages, setPlayerMessages] = useState<any[]>([]);
  const [replyText, setReplyText] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const [typingPlayerId, setTypingPlayerId] = useState<string | null>(null);
  const [credDrafts, setCredDrafts] = useState<Record<string, { user: string; pass: string }>>({});
  const [issueReplyDraft, setIssueReplyDraft] = useState<Record<string, string>>({});

  const adminSocketRef = useRef<ReturnType<typeof createRealtimeSocket> | null>(null);
  const adminFileRef = useRef<HTMLInputElement | null>(null);
  const gamePosterInputRef = useRef<HTMLInputElement | null>(null);
  const [posterUploading, setPosterUploading] = useState(false);
  const [posterPreviewBust, setPosterPreviewBust] = useState(() => Date.now());

  const playChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.26);
    } catch {
      // ignore autoplay restrictions
    }
  };

  // Push broadcast state
  const [pushTitle, setPushTitle] = useState('⚡ 20% Reload Bonus Live!');
  const [pushBody, setPushBody] = useState('Deposit $20+ right now in GameStrike.io chat and claim 20% extra play credit.');
  const [pushStatus, setPushStatus] = useState('');
  const [pushTargetUserId, setPushTargetUserId] = useState('');
  const [pushBroadcastAll, setPushBroadcastAll] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // API config editing state
  const [editingGame, setEditingGame] = useState<any | null>(null);
  const [showGameSecret, setShowGameSecret] = useState(false);
  const [showGameAdvanced, setShowGameAdvanced] = useState(false);
  const [testingGameApi, setTestingGameApi] = useState(false);
  const [gameTestStatus, setGameTestStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [editingGateway, setEditingGateway] = useState<any | null>(null);
  const [saveBanner, setSaveBanner] = useState('');
  const [rules, setRules] = useState({
    welcomeBonusPercent: 100,
    regularBonusPercent: 20,
    referralBonus: 10,
    freeplayMinWithdraw: 30,
    freeplayMaxWithdraw: 100,
    withdrawMultiplier: 3,
    minWithdrawFallback: 20,
    enforceDeviceLimit: true,
    dailyBonusPercent: 10,
    dailyBonusLabel: "Today's Bonus",
    dailyOfferText: "Today's offer is live — extra bonus on your next deposit",
    freeplayAmount: 5,
    freeplayDepositsBetweenClaims: 15,
    freeplayDepositAmountRequired: 15,
    freeplayMinGameBalance: 120,
    freeplayCashoutPercent: 10,
    freeplayFromEmails: '',
    freeplayMailboxes: [] as { email: string; password: string }[],
  });
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [copiedTicketTag, setCopiedTicketTag] = useState('');

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadOverview = async (authToken: string) => {
    try {
      const data = await apiFetch<any>('/api/admin/overview?reveal=secrets', {}, authToken);
      setDbMode(data.database);
      setPlayers(data.players || []);
      setTickets(data.tickets || []);
      setGames(data.games || []);
      setGateways(data.gateways || []);
      if (data.settings) {
        const settings = data.settings;
        const existing = Array.isArray(settings.freeplayMailboxes) ? settings.freeplayMailboxes : [];
        const legacy = String(settings.freeplayFromEmails || '')
          .split(/[\n,;]+/)
          .map((item: string) => item.trim())
          .filter((item: string) => item.includes('@'));
        setRules({
          ...settings,
          freeplayMailboxes: Array.from({ length: 5 }, (_, i) => ({
            email: existing[i]?.email || legacy[i] || '',
            password: existing[i]?.password || '',
          })),
        });
      }
      if (!selectedPlayerId && data.players?.length > 0) {
        setSelectedPlayerId(data.players[0]._id);
      }
    } catch (err: any) {
      if (err.message?.includes('Unauthorized') || err.message?.includes('Invalid')) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        setToken(null);
      }
    }
  };

  useEffect(() => {
    if (!token) return;
    loadOverview(token);

    const socket = createRealtimeSocket(token);
    adminSocketRef.current = socket;
    socket.on('admin:new-player', (newPlayer: any) => {
      setPlayers((prev) => [newPlayer, ...prev.filter((p) => p._id !== newPlayer._id)]);
    });
    socket.on('ticket:created', (ticket: any) => {
      playChime();
      setTickets((prev) =>
        prev.some((t) => t.ticketId === ticket.ticketId) ? prev : [ticket, ...prev]
      );
      setSaveBanner(
        `🔔 New Request: ${ticket.title} from ${ticket.playerName} (${ticket.ticketId})`
      );
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(`GameStrike Admin: ${ticket.ticketId}`, {
          body: `${ticket.playerName} — ${ticket.title}`,
          icon: '/gamestrike-logo.jpg',
        });
      }
    });
    socket.on('ticket:updated', (ticket: any) => {
      setTickets((prev) => prev.map((t) => (t.ticketId === ticket.ticketId ? ticket : t)));
    });
    socket.on('chat:typing', (payload: { userId: string; isTyping: boolean }) => {
      setTypingPlayerId(payload.isTyping ? String(payload.userId) : null);
    });
    socket.on('chat:message', (msg: any) => {
      if (msg.sender === 'user') {
        playChime();
        setSaveBanner(`💬 ${msg.playerName || 'Player'}: "${msg.text || 'Sent an image'}"`);
        const uid = String(msg.userId);
        // Move active player to top of Admin Inbox
        setPlayers((prev) => {
          const found = prev.find((p) => String(p._id) === uid);
          if (!found) return prev;
          return [found, ...prev.filter((p) => String(p._id) !== uid)];
        });
        if (uid !== String(selectedPlayerId)) {
          setUnreadMap((prev) => ({ ...prev, [uid]: (prev[uid] || 0) + 1 }));
        }
      }
      setPlayerMessages((prev) => {
        if (String(msg.userId) !== String(selectedPlayerId)) return prev;
        if (prev.some((m) => m._id === msg._id)) return prev;
        return [...prev, msg];
      });
    });
    socket.on('chat:message-updated', (updated: any) => {
      setPlayerMessages((prev) =>
        prev.map((m) => (String(m._id) === String(updated._id) ? updated : m))
      );
    });
    socket.on('chat:cleared', (payload: { userId?: string }) => {
      if (String(payload?.userId) !== String(selectedPlayerId)) return;
      setPlayerMessages([]);
    });
    socket.on('player:updated', (patch: any) => {
      const id = String(patch?._id || patch?.id || '');
      if (!id) return;
      setPlayers((prev) =>
        prev.map((p) => (String(p._id) === id ? { ...p, ...patch } : p))
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [token, selectedPlayerId]);

  useEffect(() => {
    if (!token || !selectedPlayerId) return;
    apiFetch<{ messages: any[] }>(`/api/admin/chat/${selectedPlayerId}`, {}, token)
      .then((res) => setPlayerMessages(res.messages || []))
      .catch(() => {});
  }, [token, selectedPlayerId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [playerMessages.length]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: any }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ contact: email, password }),
      });
      if (res.user.role !== 'admin') {
        throw new Error('This account does not have Admin permissions.');
      }
      localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
      setToken(res.token);
    } catch (err: any) {
      setAuthError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSendReply = async (
    e: React.FormEvent,
    attachment?: { url: string; name: string }
  ) => {
    e.preventDefault();
    if (!token || !selectedPlayerId) return;
    if (!replyText.trim() && !attachment) return;
    const text = replyText.trim();
    setReplyText('');
    adminSocketRef.current?.emit('chat:typing', {
      targetUserId: selectedPlayerId,
      isTyping: false,
    });
    await apiFetch(
      `/api/admin/chat/${selectedPlayerId}/reply`,
      {
        method: 'POST',
        body: JSON.stringify({
          text: text || (attachment ? `Sent image: ${attachment.name}` : ''),
          attachmentUrl: attachment?.url,
          attachmentName: attachment?.name,
        }),
      },
      token
    );
  };

  const handleDeleteConversation = async (userId: string, name: string) => {
    if (!token) return;
    if (!window.confirm(`Delete the whole chat with ${name}? This removes it for you and for the player.`)) return;
    await apiFetch(`/api/admin/chat/${userId}`, { method: 'DELETE' }, token);
    if (String(selectedPlayerId) === String(userId)) setPlayerMessages([]);
    setSaveBanner(`Chat with ${name} deleted.`);
  };

  const handleAdminEditMessage = async (msgId: string, newText: string) => {
    if (!token || !newText.trim()) return;
    const updated = await apiFetch<any>(
      `/api/chat/message/${msgId}`,
      { method: 'PATCH', body: JSON.stringify({ text: newText.trim() }) },
      token
    );
    setPlayerMessages((prev) =>
      prev.map((m) => (String(m._id) === String(updated._id) ? updated : m))
    );
    setEditingMsgId(null);
  };

  const handleAdminDeleteMessage = async (msgId: string) => {
    if (!token) return;
    const updated = await apiFetch<any>(
      `/api/chat/message/${msgId}`,
      { method: 'DELETE' },
      token
    );
    setPlayerMessages((prev) =>
      prev.map((m) => (String(m._id) === String(updated._id) ? updated : m))
    );
  };

  const handleTicketAction = async (
    ticketId: string,
    status: 'Completed' | 'Rejected',
    extra?: { gameUser?: string; gamePassword?: string }
  ) => {
    if (!token) return;
    await apiFetch(
      `/api/admin/tickets/${ticketId}`,
      { method: 'PATCH', body: JSON.stringify({ status, ...(extra || {}) }) },
      token
    );
    setSaveBanner(`Ticket ${ticketId} marked ${status} + Push Notification sent to player.`);
    setTimeout(() => setSaveBanner(''), 3500);
  };

  const handleSendIssueReply = async (ticketId: string) => {
    if (!token) return;
    const reply = (issueReplyDraft[ticketId] || '').trim();
    if (!reply) return;
    const res = await apiFetch<{ emailSent: boolean; appNotified: boolean; ticket: any }>(
      `/api/admin/tickets/${ticketId}/reply`,
      { method: 'POST', body: JSON.stringify({ reply }) },
      token
    );
    setTickets((prev) => prev.map((t) => (t.ticketId === ticketId ? { ...t, ...res.ticket } : t)));
    setIssueReplyDraft((prev) => ({ ...prev, [ticketId]: '' }));
    const emailNote = res.emailSent ? 'Email sent.' : 'Email was not sent. Check SMTP in server .env.';
    const appNote = res.appNotified
      ? 'App notification sent.'
      : 'Notification sent. The phone alert arrives after this player opens the installed app once while signed in.';
    setSaveBanner(`Reply delivered in chat. ${emailNote} ${appNote}`);
    setTimeout(() => setSaveBanner(''), 6000);
  };

  const gameSlugFromDraft = (game: any) =>
    String(
      game?.slug ||
        String(game?.name || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        ''
    );

  const openAddGameFromPreset = (preset?: GameApiPreset) => {
    setPosterPreviewBust(Date.now());
    setShowGameSecret(false);
    setGameTestStatus(null);
    if (preset) {
      setShowGameAdvanced(false);
      setEditingGame({
        isNew: true,
        slug: preset.slug,
        name: preset.name,
        tag: 'Official API',
        category: preset.category,
        platforms: ['Web', 'iOS', 'Android'],
        minDeposit: 5,
        initials: preset.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'GS',
        imageUrl: preset.poster,
        downloadUrl: preset.downloadUrl || '',
        playerLink: preset.playerLink || '',
        accentFrom: preset.accentFrom,
        accentTo: preset.accentTo,
        enabled: true,
        apiConfig: {
          provider: preset.provider,
          baseUrl: preset.baseUrl,
          apiKey: '',
          apiSecret: '',
          agentId: '',
          isConnected: true,
        },
      });
      return;
    }
    setShowGameAdvanced(true);
    const first = GAME_API_PRESETS[4];
    setEditingGame({
      isNew: true,
      slug: '',
      name: '',
      tag: 'Official API',
      category: 'Hot',
      platforms: ['Web', 'iOS', 'Android'],
      minDeposit: 5,
      initials: 'GS',
      imageUrl: '',
      downloadUrl: '',
      playerLink: '',
      accentFrom: first.accentFrom,
      accentTo: first.accentTo,
      enabled: true,
      apiConfig: {
        provider: 'agent-jwt',
        baseUrl: '',
        apiKey: '',
        apiSecret: '',
        agentId: '',
        isConnected: true,
      },
    });
  };

  const handleTestGameConnection = async () => {
    if (!token || !editingGame) return;
    setTestingGameApi(true);
    setGameTestStatus(null);
    try {
      const slug = gameSlugFromDraft(editingGame);
      const res = await apiFetch<{ ok: boolean; agentBalance?: string | number }>(
        '/api/admin/games/test-connection',
        {
          method: 'POST',
          body: JSON.stringify({
            slug,
            name: editingGame.name,
            apiConfig: editingGame.apiConfig,
          }),
        },
        token
      );
      const bal = res.agentBalance ?? '0';
      if (slug) {
        setAgentBalances((prev) => ({ ...prev, [slug]: String(bal) }));
        setAgentLiveCheck((prev) => ({ ...prev, [slug]: 'ok' }));
      }
      setGameTestStatus({ ok: true, text: `✅ API Connected! Store Balance: ${bal}` });
    } catch (err: any) {
      const slug = gameSlugFromDraft(editingGame);
      if (slug) setAgentLiveCheck((prev) => ({ ...prev, [slug]: 'fail' }));
      setGameTestStatus({ ok: false, text: `⚠️ ${err.message || 'Connection failed'}` });
    } finally {
      setTestingGameApi(false);
    }
  };

  const handleTestCreateGameId = async () => {
    if (!token || !editingGame) return;
    setTestingGameApi(true);
    setGameTestStatus(null);
    try {
      const slug = gameSlugFromDraft(editingGame);
      const res = await apiFetch<{ ok: boolean; loginId?: string; tempPass?: string }>(
        '/api/admin/games/test-create-id',
        {
          method: 'POST',
          body: JSON.stringify({
            slug,
            name: editingGame.name,
            apiConfig: editingGame.apiConfig,
          }),
        },
        token
      );
      setGameTestStatus({
        ok: true,
        text: `✅ Auto Create ID Works! Test Login: ${res.loginId || 'created'} (Pass: ${res.tempPass || '—'})`,
      });
    } catch (err: any) {
      setGameTestStatus({
        ok: false,
        text: `⚠️ Auto Create Failed: ${err.message || 'Check vendor create-player permissions'}`,
      });
    } finally {
      setTestingGameApi(false);
    }
  };

  const handleAutoCreateTicketId = async (ticketId: string) => {
    if (!token) return;
    try {
      const res = await apiFetch<{ ok: boolean; ticket?: any; account?: { loginId?: string } }>(
        `/api/admin/tickets/${ticketId}/auto-create-game-id`,
        { method: 'POST' },
        token
      );
      if (res?.ticket) {
        setTickets((prev) => prev.map((t) => (t.ticketId === ticketId ? res.ticket : t)));
      }
      setSaveBanner(`✅ Created ${res?.ticket?.game || 'Game'} ID (${res?.account?.loginId || ''}) & sent to player!`);
      setTimeout(() => setSaveBanner(''), 5000);
    } catch (err: any) {
      setSaveBanner(`⚠️ Auto Create Failed (${ticketId}): ${err.message || 'API error'}`);
      setTimeout(() => setSaveBanner(''), 6000);
    }
  };

  const handleDeleteGame = async (g: any) => {
    if (!token || !g?.slug) return;
    if (!window.confirm(`Delete "${g.name}" from the lobby & admin panel?`)) return;
    await apiFetch(`/api/admin/games/${g.slug}`, { method: 'DELETE' }, token);
    await loadOverview(token);
    setSaveBanner(`${g.name} removed.`);
    setTimeout(() => setSaveBanner(''), 3000);
  };

  const handleSaveGameApi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingGame) return;
    const slug = gameSlugFromDraft(editingGame);
    const { isNew: _isNew, ...cleanDraft } = editingGame;
    const payload = { ...cleanDraft, slug };
    await apiFetch(`/api/admin/games/${slug}`, { method: 'PUT', body: JSON.stringify(payload) }, token);
    await loadOverview(token);
    const isLiveApi =
      Boolean(payload.apiConfig?.isConnected) &&
      String(payload.apiConfig?.provider || '').toLowerCase() !== 'manual';
    if (isLiveApi) {
      try {
        const balRes = await apiFetch<any>(`/api/admin/games/${slug}/agent-balance`, {}, token);
        const bal = String(balRes.agentBalance ?? '0');
        setAgentBalances((prev) => ({ ...prev, [slug]: bal }));
        setSaveBanner(`✅ ${payload.name} saved & API connected! Store Balance: ${bal}`);
      } catch (err: any) {
        setSaveBanner(`Saved ${payload.name}, API check needs attention: ${err.message}`);
      }
    } else {
      setSaveBanner(`Saved ${payload.name}.`);
    }
    setEditingGame(null);
    setTimeout(() => setSaveBanner(''), 5500);
  };

  const handleUploadGamePoster = async (file: File | undefined) => {
    if (!token || !editingGame || !file) return;
    const slug = gameSlugFromDraft(editingGame);
    if (!slug) {
      alert('Enter a game name first.');
      return;
    }
    setPosterUploading(true);
    try {
      const dataUrl = await prepareGamePosterDataUrl(file);
      const saved = await apiFetch<any>(
        `/api/admin/games/${slug}/poster`,
        {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        },
        token
      );
      const nextUrl = saved?.imageUrl || '';
      setEditingGame((prev: any) => (prev ? { ...prev, slug, imageUrl: nextUrl } : prev));
      setGames((prev) => prev.map((g) => (g.slug === slug ? { ...g, imageUrl: nextUrl } : g)));
      setPosterPreviewBust(Date.now());
      setSaveBanner(`Poster updated for ${editingGame.name}.`);
      setTimeout(() => setSaveBanner(''), 3500);
    } catch (err: any) {
      const msg = err.message || 'Poster upload failed.';
      alert(
        msg.includes('404')
          ? `${msg}\n\nRestart the API server (pm2 restart gamestrike-api or npm run dev in server/).`
          : msg
      );
    } finally {
      setPosterUploading(false);
      if (gamePosterInputRef.current) gamePosterInputRef.current.value = '';
    }
  };

  const handleSaveGatewayApi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !editingGateway) return;
    await apiFetch(
      `/api/admin/gateways/${editingGateway.slug}`,
      { method: 'PUT', body: JSON.stringify(editingGateway) },
      token
    );
    await loadOverview(token);
    setEditingGateway(null);
    setSaveBanner(`Saved ${editingGateway.name}.`);
    setTimeout(() => setSaveBanner(''), 3500);
  };

  const isApiGateway = (gw: any) =>
    String(gw?.apiConfig?.provider || '').toLowerCase() === 'taptapup' ||
    (Boolean(gw?.apiConfig?.isConnected) && String(gw?.apiConfig?.provider || '') !== 'manual');

  const handleToggleGateway = async (gw: any) => {
    if (!token) return;
    const show = gw.enabled === false;
    await apiFetch(
      `/api/admin/gateways/${gw.slug}/visibility`,
      { method: 'PATCH', body: JSON.stringify({ enabled: show }) },
      token
    );
    await loadOverview(token);
    setSaveBanner(show ? `${gw.name} is visible to players.` : `${gw.name} is hidden from players.`);
    setTimeout(() => setSaveBanner(''), 2500);
  };

  const handleDeleteGateway = async (gw: any) => {
    if (!token || isApiGateway(gw)) return;
    if (!window.confirm(`Delete ${gw.name}? Players will stop seeing this method.`)) return;
    await apiFetch(`/api/admin/gateways/${gw.slug}`, { method: 'DELETE' }, token);
    await loadOverview(token);
    setSaveBanner(`${gw.name} deleted.`);
    setTimeout(() => setSaveBanner(''), 2500);
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const saved = await apiFetch<any>(
      '/api/admin/settings',
      { method: 'PUT', body: JSON.stringify(rules) },
      token
    );
    setRules(saved);
    setSaveBanner('Bonus percentages & Withdrawal Multiplier saved live!');
    setTimeout(() => setSaveBanner(''), 3500);
  };

  const handleCheckAgentBalance = async (slug: string, name: string) => {
    if (!token) return;
    try {
      const res = await apiFetch<any>(`/api/admin/games/${slug}/agent-balance`, {}, token);
      const bal = String(res.agentBalance ?? '0');
      setAgentBalances((prev) => ({ ...prev, [slug]: bal }));
      setAgentLiveCheck((prev) => ({ ...prev, [slug]: 'ok' }));
      setSaveBanner(`${name} Store/Agent Balance: ${bal}`);
    } catch (err: any) {
      setAgentLiveCheck((prev) => ({ ...prev, [slug]: 'fail' }));
      setSaveBanner(`⚠️ ${name}: ${err.message}`);
    }
  };

  const handleCheckPlayerBalance = async (ticketId: string, gameName: string, loginId: string) => {
    if (!token || !gameName || !loginId) return;
    const slug = gameName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    try {
      const res = await apiFetch<any>(
        `/api/admin/games/${slug}/player-balance`,
        { method: 'POST', body: JSON.stringify({ loginId }) },
        token
      );
      const bal = String(res.userBalance ?? '0');
      setPlayerBalLookup((prev) => ({ ...prev, [ticketId]: bal }));
      setSaveBanner(`Live Balance for ${loginId} on ${gameName}: $${bal}`);
    } catch (err: any) {
      setSaveBanner(`⚠️ Balance Check (${gameName}): ${err.message}`);
    }
  };

  const handleForceOffline = async (gameName: string, loginId: string) => {
    if (!token || !gameName || !loginId) return;
    const slug = gameName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    try {
      await apiFetch(
        `/api/admin/games/${slug}/force-offline`,
        { method: 'POST', body: JSON.stringify({ loginId }) },
        token
      );
      setSaveBanner(`✅ Forced ${loginId} offline on ${gameName} — ready for withdraw!`);
    } catch (err: any) {
      setSaveBanner(`⚠️ Force Offline (${gameName}): ${err.message}`);
    }
  };

  const handleExportCsv = () => {
    const header = ['TicketID', 'Type', 'Player', 'Game', 'GameUser', 'Amount', 'Bonus', 'TotalCredit', 'Method', 'Status', 'CreatedAt'];
    const rows = tickets.map((t) => [
      t.ticketId,
      t.type,
      t.playerName,
      t.game || '',
      t.gameUser || '',
      t.amount ?? '',
      t.bonusAmount ?? '',
      t.totalCredit ?? '',
      t.method || '',
      t.status,
      t.createdAt || '',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gamestrike-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAdminSignOut = () => {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setToken(null);
    setMobileNavOpen(false);
  };

  const handleBroadcastPush = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!pushBroadcastAll && !pushTargetUserId) {
      setPushStatus('Pick a player, or enable “Send to all players” for a marketing blast.');
      setTimeout(() => setPushStatus(''), 4500);
      return;
    }
    const res = await apiFetch<any>(
      '/api/admin/push/send',
      {
        method: 'POST',
        body: JSON.stringify({
          title: pushTitle,
          body: pushBody,
          url: '/#/chat',
          broadcastAll: pushBroadcastAll,
          userId: pushBroadcastAll ? undefined : pushTargetUserId,
        }),
      },
      token
    );
    setPushStatus(
      `Sent lock-screen push to ${res.recipients} player(s) (WebPush: ${res.totalWeb}, FCM: ${res.totalFcm}).`
    );
    setTimeout(() => setPushStatus(''), 4500);
  };

  if (!token) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          background: 'var(--bg-app)',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 20,
            padding: 28,
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
            <BrandLogo size="md" subtitle="ADMIN PANEL APP" />
            <button type="button" className="btn-secondary" style={{ padding: '6px 10px', fontSize: '0.76rem' }} onClick={onBackToPlayerApp}>
              Player App
            </button>
          </div>

          <h2 className="auth-heading">Admin Business Suite</h2>
          <p className="auth-sub">
            Manage live player chats, deposits, cashouts, Game APIs, Payment Gateways & Lock-Screen Push.
          </p>

          {authError && (
            <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', color: '#ef4444', fontSize: '0.84rem', marginBottom: 14 }}>
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminLogin} autoComplete="off">
            <div className="field-group">
              <label className="field-label">Admin Email</label>
              <input
                className="field-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                name="gs-admin-email"
                placeholder="Your admin email"
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label">Password</label>
              <input
                className="field-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                name="gs-admin-password"
                placeholder="From server .env"
                required
              />
            </div>
            <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={loading}>
              <ShieldCheck size={17} />
              <span>{loading ? 'Signing In...' : 'Open Admin Panel App'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const selectedPlayer = players.find((p) => p._id === selectedPlayerId);
  const accountListPlayers = useMemo(() => {
    if (!accountsSharedIpOnly) return players;
    return players.filter((p) => Number(p.sharedIpAccountCount || 0) > 1);
  }, [players, accountsSharedIpOnly]);
  const pendingCount = tickets.filter((t) => t.status === 'Processing').length;

  const playerListFlag = (p: any, size = 16) => (
    <PlayerCountryFlag code={p.loginCountry} title={p.loginCountryName} size={size} />
  );

  const playerSharedBadge = (p: any) =>
    Number(p.sharedIpAccountCount || 0) > 1 ? (
      <span
        style={{
          marginLeft: 6,
          fontSize: '0.62rem',
          fontWeight: 800,
          padding: '1px 5px',
          borderRadius: 4,
          background: 'rgba(244,63,94,0.25)',
          color: '#fda4af',
        }}
        title="Multiple accounts on same network"
      >
        ×{p.sharedIpAccountCount}
      </span>
    ) : null;

  const togglePlayerSuspend = async (player: any) => {
    if (!token || !player?._id) return;
    const isSuspended = player.status === 'suspended';
    const confirmMsg = isSuspended
      ? `Reactivate account for ${player.name}?`
      : `Suspend ${player.name} and block this device? They cannot sign in or chat again from that device.`;
    if (!window.confirm(confirmMsg)) return;
    try {
      const res = await apiFetch<{ ok: boolean; player: any }>(
        `/api/admin/players/${player._id}/toggle-suspend`,
        {
          method: 'POST',
          body: JSON.stringify({
            status: isSuspended ? 'active' : 'suspended',
            reason: isSuspended ? '' : 'Violated terms / multi-account abuse',
          }),
        },
        token
      );
      if (res.player) {
        setPlayers((prev) =>
          prev.map((p) => (String(p._id) === String(res.player._id) ? { ...p, ...res.player } : p))
        );
      }
    } catch (err: any) {
      alert(err.message || 'Could not update suspension.');
    }
  };

  const playerTicketStats = (p: any) => ({
    depositsCompleted: Number(p?.stats?.depositsCompleted ?? 0),
    depositsPending: Number(p?.stats?.depositsPending ?? 0),
    withdrawsCompleted: Number(p?.stats?.withdrawsCompleted ?? 0),
    withdrawsPending: Number(p?.stats?.withdrawsPending ?? 0),
    freeplayTickets: Number(p?.stats?.freeplayTickets ?? 0),
    gameIds: Number(p?.stats?.gameIds ?? 0),
  });

  const refreshPlayerProfile = async (playerId: string) => {
    if (!token) return;
    try {
      const res = await apiFetch<{ player: any }>(`/api/admin/players/${playerId}/profile`, {}, token);
      if (res.player) {
        setPlayers((prev) =>
          prev.map((p) => (String(p._id) === String(res.player._id) ? res.player : p))
        );
      }
    } catch {
      // ignore
    }
  };

  const navItems = [
    { id: 'analytics' as const, label: 'Analytics & Profit', icon: BarChart3 },
    { id: 'accounts' as const, label: 'Player Accounts', count: players.length, icon: Users },
    { id: 'inbox' as const, label: 'Player Inbox', count: players.length, icon: MessageSquare },
    { id: 'tickets' as const, label: 'Cashier & Issues', count: pendingCount, icon: Ticket },
    { id: 'games' as const, label: 'Games & APIs', icon: Gamepad2 },
    { id: 'gateways' as const, label: 'Payment APIs', icon: Landmark },
    { id: 'rules' as const, label: 'Bonus & Rules', icon: Sliders },
    { id: 'push' as const, label: 'Lock-Screen Push', icon: BellRing },
  ];

  // Live Financial Metrics
  const completedDeposits = tickets
    .filter((t) => t.type === 'deposit' && t.status === 'Completed')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const completedCashouts = tickets
    .filter((t) => t.type === 'withdraw' && t.status === 'Completed')
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const netProfit = completedDeposits - completedCashouts;
  const totalReferrals = players.reduce((sum, p) => sum + Number(p.referralCount || 0), 0);

  const activeNavLabel = navItems.find((n) => n.id === tab)?.label || 'Admin Panel';

  return (
    <div className={`admin-shell ${mobileNavOpen ? 'admin-shell--nav-open' : ''}`}>
      {mobileNavOpen ? (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label="Close menu"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      {/* LEFT ADMIN SIDEBAR */}
      <aside className={`admin-sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
        <div className="admin-sidebar-brand">
          <BrandLogo size="sm" subtitle="ADMIN SUITE" />
        </div>

        <nav className="admin-sidebar-nav">
          <div className="admin-nav-label">MANAGEMENT</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`admin-nav-item ${tab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setTab(item.id);
                  setMobileNavOpen(false);
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Icon size={17} />
                  <span>{item.label}</span>
                </div>
                {item.count !== undefined && (
                  <span className={`admin-nav-badge ${item.id === 'tickets' && item.count > 0 ? 'urgent' : ''}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="admin-sidebar-footer">
          <span className="status-pill verified" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: '100%', justifyContent: 'center', padding: '7px 10px' }}>
            <Database size={13} />
            <span>{dbMode}</span>
          </span>
          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1, padding: '8px 10px', fontSize: '0.78rem' }}
              onClick={onBackToPlayerApp}
            >
              Player App
            </button>
            <button
              type="button"
              className="btn-secondary admin-sidebar-logout"
              title="Sign Out Admin"
              onClick={handleAdminSignOut}
            >
              <LogOut size={16} />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* RIGHT MAIN WORKSPACE (FIXED HEIGHT WITH INTERNAL SCROLL) */}
      <div className="admin-workspace">
        <header className="admin-topbar">
          <div className="admin-topbar-start">
            <button
              type="button"
              className="icon-btn admin-menu-btn"
              aria-label="Open menu"
              onClick={() => setMobileNavOpen((open) => !open)}
            >
              <Menu size={20} />
            </button>
            <h2 className="admin-topbar-title">{activeNavLabel}</h2>
          </div>

          <div className="admin-topbar-actions">
            <button
              type="button"
              className="btn-secondary admin-topbar-logout"
              onClick={handleAdminSignOut}
            >
              <LogOut size={15} />
              <span>Log out</span>
            </button>
            <a
              href="/downloads/GameStrike-Admin.apk"
              download="GameStrike-Admin.apk"
              className="btn-secondary"
              style={{ padding: '7px 12px', fontSize: '0.78rem', textDecoration: 'none' }}
              title="Download the GameStrike Admin Android app"
            >
              <Download size={15} />
              <span>Admin APK</span>
            </a>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '7px 12px', fontSize: '0.78rem' }}
              title="Enable Admin Lock-Screen Alerts"
              onClick={() => enableLockScreenPush(token)}
            >
              <BellRing size={15} color="#ffd166" />
              <span>Enable Alerts</span>
            </button>
            <button type="button" className="icon-btn admin-theme-btn" onClick={onToggleTheme}>
              {darkMode ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </header>

        {saveBanner && (
          <div className="admin-live-banner">
            <span>{saveBanner}</span>
            <button
              type="button"
              style={{ color: 'inherit', fontWeight: 700, fontSize: '0.78rem' }}
              onClick={() => setSaveBanner('')}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 0: ADMIN ANALYTICS & DAILY PROFIT DASHBOARD */}
        {tab === 'analytics' && (
          <div className="admin-scroll-body">
            <div className="games-container" style={{ maxWidth: 1200, paddingTop: 20 }}>
              <div className="section-head">
                <div>
                  <h2>Revenue, Profit &amp; Operations Overview</h2>
                  <p>Real-time summary of completed deposits, cashouts, net profit, players &amp; referrals.</p>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '9px 15px', fontSize: '0.82rem' }}
                  onClick={handleExportCsv}
                >
                  <Download size={15} />
                  <span>Export CSV Report</span>
                </button>
              </div>

              <div className="admin-api-grid" style={{ marginBottom: 24 }}>
                <div className="admin-api-card">
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Total Deposits (Completed)
                  </div>
                  <div className="mono" style={{ fontSize: '1.8rem', fontWeight: 700, color: '#4ade80' }}>
                    ${completedDeposits.toFixed(2)}
                  </div>
                </div>
                <div className="admin-api-card">
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Total Cashouts (Completed)
                  </div>
                  <div className="mono" style={{ fontSize: '1.8rem', fontWeight: 700, color: '#ffd166' }}>
                    ${completedCashouts.toFixed(2)}
                  </div>
                </div>
                <div className="admin-api-card">
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Net Profit
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontSize: '1.8rem',
                      fontWeight: 700,
                      color: netProfit >= 0 ? '#4ade80' : '#ff476c',
                    }}
                  >
                    ${netProfit.toFixed(2)}
                  </div>
                </div>
                <div className="admin-api-card">
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Registered Players
                  </div>
                  <div className="mono" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                    {players.length}
                  </div>
                </div>
                <div className="admin-api-card">
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Pending Cashier Queue
                  </div>
                  <div className="mono" style={{ fontSize: '1.8rem', fontWeight: 700, color: '#ff476c' }}>
                    {pendingCount}
                  </div>
                </div>
                <div className="admin-api-card">
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                    Referrals Converted
                  </div>
                  <div className="mono" style={{ fontSize: '1.8rem', fontWeight: 700, color: '#ffd166' }}>
                    {totalReferrals}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'accounts' && (
          <div className="admin-inbox-grid">
            <div className="admin-players-col">
              <div className="sidebar-section-label" style={{ paddingLeft: 8, paddingRight: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span>
                    All accounts ({accountsSharedIpOnly ? accountListPlayers.length : players.length})
                  </span>
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 8,
                    fontSize: '0.72rem',
                    color: 'var(--text-muted)',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={accountsSharedIpOnly}
                    onChange={(e) => setAccountsSharedIpOnly(e.target.checked)}
                  />
                  Same network (2+)
                </label>
              </div>
              {accountListPlayers.length === 0 ? (
                <p style={{ padding: 12, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {accountsSharedIpOnly ? 'No multi-account networks match.' : 'No registered players yet.'}
                </p>
              ) : (
                accountListPlayers.map((p) => (
                  <button
                    key={p._id}
                    type="button"
                    className={`thread-item ${selectedPlayerId === p._id ? 'active' : ''}`}
                    onClick={() => setSelectedPlayerId(p._id)}
                  >
                    <div className="user-avatar-circle">{p.name?.slice(0, 2).toUpperCase()}</div>
                    <div className="thread-meta">
                      <div className="thread-meta-top">
                        <span className="thread-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {playerListFlag(p, 14)}
                          <span className="truncate">{p.name}</span>
                          {playerSharedBadge(p)}
                          {p.status === 'suspended' && (
                            <span style={{ marginLeft: 6, fontSize: '0.65rem', padding: '1px 5px', borderRadius: 4, background: '#ef4444', color: '#fff' }}>
                              SUSPENDED
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="thread-preview mono">
                        {p.id} • dep {p.stats?.depositsCompleted ?? 0} / wd {p.stats?.withdrawsCompleted ?? 0}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="admin-scroll-body" style={{ flex: 1, minWidth: 0 }}>
              {selectedPlayer ? (
                <div className="games-container" style={{ maxWidth: 1100, paddingTop: 16, paddingBottom: 24 }}>
                  <div className="section-head" style={{ marginBottom: 16 }}>
                    <div>
                      <h2>{selectedPlayer.name}</h2>
                      <p className="mono" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {selectedPlayer.id} • {selectedPlayer.contact} • joined {selectedPlayer.joinedAt}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                        onClick={() => refreshPlayerProfile(String(selectedPlayer._id))}
                      >
                        <RefreshCw size={14} />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '7px 12px', fontSize: '0.78rem' }}
                        onClick={() => setTab('inbox')}
                      >
                        <MessageSquare size={14} />
                        <span>Open chat</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{
                          padding: '7px 12px',
                          fontSize: '0.78rem',
                          color: selectedPlayer.status === 'suspended' ? '#4ade80' : '#f87171',
                        }}
                        onClick={() => togglePlayerSuspend(selectedPlayer)}
                      >
                        {selectedPlayer.status === 'suspended' ? 'Reactivate' : 'Suspend + block device'}
                      </button>
                    </div>
                  </div>

                  <div className="admin-api-grid" style={{ marginBottom: 18 }}>
                    {(() => {
                      const s = playerTicketStats(selectedPlayer);
                      return [
                        ['Deposits done', s.depositsCompleted, '#4ade80'],
                        ['Deposits pending', s.depositsPending, '#ffd166'],
                        ['Cashouts done', s.withdrawsCompleted, '#60a5fa'],
                        ['Cashouts pending', s.withdrawsPending, '#f472b6'],
                        ['Freeplay tickets', s.freeplayTickets, '#a78bfa'],
                        ['Game IDs', s.gameIds, '#94a3b8'],
                      ];
                    })().map(([label, val, color]) => (
                      <div key={String(label)} className="admin-api-card">
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
                          {label}
                        </div>
                        <div className="mono" style={{ fontSize: '1.45rem', fontWeight: 700, color: String(color) }}>
                          {val}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="wallet-panel" style={{ marginBottom: 14 }}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Device &amp; client</div>
                    <div style={{ display: 'grid', gap: 6, fontSize: '0.84rem' }}>
                      <div>
                        <strong>Platform:</strong>{' '}
                        <span className="mono">{selectedPlayer.lastClientPlatform || '—'}</span>
                        {selectedPlayer.lastBrowserLabel ? ` • ${selectedPlayer.lastBrowserLabel}` : ''}
                      </div>
                      <div>
                        <strong>Device ID:</strong>{' '}
                        <span className="mono" style={{ wordBreak: 'break-all' }}>
                          {selectedPlayer.deviceId || '—'}
                        </span>
                      </div>
                      <div>
                        <strong>Fingerprint:</strong>{' '}
                        <span className="mono" style={{ wordBreak: 'break-all' }}>
                          {selectedPlayer.deviceFingerprint || '—'}
                        </span>
                      </div>
                      <div>
                        <strong>Last login country:</strong>{' '}
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {playerListFlag(selectedPlayer, 18)}
                          {selectedPlayer.loginCountryName || selectedPlayer.loginCountry || 'Unknown'}
                        </span>
                        {playerSharedBadge(selectedPlayer)}
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.78rem', wordBreak: 'break-word' }}>
                        {selectedPlayer.lastUserAgent || 'No user-agent captured yet.'}
                      </div>
                      {selectedPlayer.isDeviceBlocked && (
                        <div style={{ color: '#ef4444', fontWeight: 700 }}>
                          Device blocked: {selectedPlayer.deviceBlockReason || 'Admin suspension'}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="wallet-panel" style={{ marginBottom: 14 }}>
                    <div style={{ fontWeight: 700, marginBottom: 8 }}>Freeplay progress</div>
                    <div className="mono" style={{ fontSize: '0.86rem' }}>
                      Claims: {selectedPlayer.freeplayClaimCount ?? 0} • Deposit total since last freeplay: $
                      {Number(selectedPlayer.depositAmountSinceLastFreeplay ?? 0).toFixed(2)} / $
                      {Number(rules.freeplayDepositAmountRequired ?? rules.freeplayDepositsBetweenClaims ?? 15).toFixed(2)}{' '}
                      required
                    </div>
                  </div>

                  <div className="wallet-panel">
                    <div style={{ fontWeight: 700, marginBottom: 10 }}>Recent tickets</div>
                    {(selectedPlayer.recentTickets || []).length === 0 ? (
                      <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>No tickets yet.</p>
                    ) : (
                      <div style={{ display: 'grid', gap: 8, maxHeight: 320, overflow: 'auto' }}>
                        {(selectedPlayer.recentTickets || []).map((t: any) => (
                          <div
                            key={t.ticketId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: 10,
                              fontSize: '0.82rem',
                              borderBottom: '1px solid var(--border-soft)',
                              paddingBottom: 6,
                            }}
                          >
                            <span className="mono">{t.ticketId}</span>
                            <span>{t.type}</span>
                            <span>{t.status}</span>
                            <span>{t.amount != null ? `$${Number(t.amount).toFixed(2)}` : '—'}</span>
                            <span style={{ color: 'var(--text-muted)' }}>{t.game || ''}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
                  Select a player to view full account details.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 1: LIVE PLAYER INBOX (PROPERLY LOCKED HEIGHT & SCROLLABLE) */}
        {tab === 'inbox' && (
          <div className="admin-inbox-grid">
            <div className="admin-players-col">
              <div className="sidebar-section-label" style={{ paddingLeft: 8 }}>
                Active Players ({players.length})
              </div>
              {players.length === 0 ? (
                <p style={{ padding: 12, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  No players yet. Open Player App in another tab and sign in to test live real-time chat!
                </p>
              ) : (
                players.map((p) => (
                  <button
                    key={p._id}
                    type="button"
                    className={`thread-item ${selectedPlayerId === p._id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedPlayerId(p._id);
                      setUnreadMap((prev) => ({ ...prev, [String(p._id)]: 0 }));
                    }}
                  >
                    <div className="user-avatar-circle">{p.name?.slice(0, 2).toUpperCase()}</div>
                    <div className="thread-meta">
                      <div className="thread-meta-top">
                        <span className="thread-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {playerListFlag(p, 14)}
                          <span className="truncate">{p.name}</span>
                          {playerSharedBadge(p)}
                          {p.status === 'suspended' && (
                            <span style={{ marginLeft: 6, fontSize: '0.65rem', padding: '1px 5px', borderRadius: 4, background: '#ef4444', color: '#fff' }}>
                              SUSPENDED
                            </span>
                          )}
                        </span>
                        {(unreadMap[String(p._id)] || 0) > 0 && (
                          <span className="admin-nav-badge urgent">
                            {unreadMap[String(p._id)]}
                          </span>
                        )}
                      </div>
                      <div className="thread-preview mono">{p.id} • {p.contact}</div>
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="chat-main">
            {selectedPlayer ? (
              <>
                <div className="chat-header">
                  <div>
                    <div className="chat-header-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {playerListFlag(selectedPlayer, 20)}
                      <span>{selectedPlayer.name}</span>
                      {playerSharedBadge(selectedPlayer)}
                    </div>
                    <div className="mono" style={{ fontSize: '0.76rem', color: typingPlayerId === String(selectedPlayer._id) ? '#4ade80' : 'var(--text-muted)' }}>
                      {typingPlayerId === String(selectedPlayer._id)
                        ? 'Player is typing...'
                        : `${selectedPlayer.id} • ${selectedPlayer.contact} • ${
                            selectedPlayer.lastClientPlatform || 'web'
                          }${
                            selectedPlayer.lastBrowserLabel ? ` / ${selectedPlayer.lastBrowserLabel}` : ''
                          } • dep ${playerTicketStats(selectedPlayer).depositsCompleted} / wd ${
                            playerTicketStats(selectedPlayer).withdrawsCompleted
                          }`}
                    </div>
                  </div>
                  <form
                    style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!token) return;
                      const input = (e.currentTarget.elements.namedItem('walletBalance') as HTMLInputElement).value;
                      const res = await apiFetch<{ user: any }>(
                        `/api/admin/players/${selectedPlayer._id}/wallet`,
                        { method: 'PATCH', body: JSON.stringify({ walletBalance: Number(input) }) },
                        token
                      );
                      setPlayers((prev) => prev.map((p) => (String(p._id) === String(res.user._id) ? { ...p, ...res.user } : p)));
                    }}
                  >
                    <input
                      name="walletBalance"
                      className="field-input mono"
                      type="number"
                      min={0}
                      step="0.01"
                      defaultValue={Number(selectedPlayer.walletBalance || 0)}
                      key={`${selectedPlayer._id}-${selectedPlayer.walletBalance || 0}`}
                      style={{ width: 110, padding: '6px 8px' }}
                    />
                    <button type="submit" className="btn-secondary" style={{ padding: '6px 10px', fontSize: '0.74rem' }}>
                      Set wallet
                    </button>
                  </form>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        padding: '6px 11px',
                        fontSize: '0.74rem',
                        borderColor: selectedPlayer.status === 'suspended'
                          ? 'rgba(239, 68, 68, 0.5)'
                          : 'rgba(255, 31, 75, 0.25)',
                        color: selectedPlayer.status === 'suspended' ? '#ef4444' : '#f87171',
                      }}
                      onClick={() => togglePlayerSuspend(selectedPlayer)}
                    >
                      {selectedPlayer.status === 'suspended' ? '🚫 Suspended (Reactivate)' : '⛔ Suspend Player'}
                    </button>

                    <button
                      type="button"
                      className="btn-secondary"
                      style={{
                        padding: '6px 11px',
                        fontSize: '0.74rem',
                        color: '#dc2626',
                      }}
                      onClick={() => handleDeleteConversation(selectedPlayer._id, selectedPlayer.name)}
                    >
                      <Trash2 size={13} /> Delete chat
                    </button>
                  </div>
                </div>

                <div className="chat-messages">
                  {playerMessages.map((m) => {
                    const msgId = String(m._id || m.id);
                    const isAgentSide = m.sender === 'agent';
                    return (
                      <div key={msgId} className={`msg-row ${isAgentSide ? 'user' : 'agent'}`}>
                        <div className="msg-content-wrap">
                          {m.deletedForEveryone ? (
                            <div className="msg-bubble msg-deleted-bubble">
                              🚫 This message was deleted
                            </div>
                          ) : (
                            <>
                              {m.attachmentUrl && (
                                <div className="msg-attachment">
                                  <img src={m.attachmentUrl} alt="Receipt" />
                                </div>
                              )}
                              {editingMsgId === msgId ? (
                                <form
                                  className="msg-edit-box"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    handleAdminEditMessage(msgId, editingText);
                                  }}
                                >
                                  <input
                                    className="field-input"
                                    style={{ padding: '7px 10px', fontSize: '0.84rem' }}
                                    value={editingText}
                                    onChange={(e) => setEditingText(e.target.value)}
                                    autoFocus
                                  />
                                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                                    <button type="submit" className="btn-primary" style={{ padding: '5px 11px', fontSize: '0.75rem' }}>
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      style={{ padding: '5px 10px', fontSize: '0.75rem' }}
                                      onClick={() => setEditingMsgId(null)}
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              ) : (
                                <div className="msg-bubble-wrap">
                                  <div className="msg-actions">
                                    {isAgentSide && (
                                      <button
                                        type="button"
                                        className="msg-act-btn"
                                        title="Edit message"
                                        onClick={() => {
                                          setEditingMsgId(msgId);
                                          setEditingText(m.text || '');
                                        }}
                                      >
                                        <Pencil size={13} />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="msg-act-btn danger"
                                      title="Delete for everyone"
                                      onClick={() => handleAdminDeleteMessage(msgId)}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                  <div className="msg-bubble">
                                    <ChatMessageText text={m.text || ''} />
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                          <div className="msg-meta mono">
                            <span>{isAgentSide ? 'You (Admin)' : selectedPlayer.name}</span>
                            {m.edited && !m.deletedForEveryone && <span>• edited</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatEndRef} />
                </div>

                <div className="chat-composer-wrap">
                  <form className="chat-composer" onSubmit={handleSendReply}>
                    <input
                      ref={adminFileRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            handleSendReply(
                              { preventDefault: () => {} } as React.FormEvent,
                              { url: reader.result, name: file.name }
                            );
                          }
                        };
                        reader.readAsDataURL(file);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      title="Send screenshot / receipt image to player"
                      onClick={() => adminFileRef.current?.click()}
                    >
                      <ImagePlus size={18} />
                    </button>
                    <input
                      type="text"
                      placeholder={`Reply live to ${selectedPlayer.name} (real-time + lock-screen push)...`}
                      value={replyText}
                      onChange={(e) => {
                        setReplyText(e.target.value);
                        adminSocketRef.current?.emit('chat:typing', {
                          targetUserId: selectedPlayer._id,
                          isTyping: e.target.value.trim().length > 0,
                        });
                      }}
                      onBlur={() =>
                        adminSocketRef.current?.emit('chat:typing', {
                          targetUserId: selectedPlayer._id,
                          isTyping: false,
                        })
                      }
                    />
                    <button type="submit" className="send-btn" disabled={!replyText.trim()}>
                      <Send size={16} />
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)' }}>
                Select a player conversation to reply live.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CASHIER TICKETS */}
      {tab === 'tickets' && (
        <div className="admin-scroll-body">
          <div className="games-container" style={{ maxWidth: 1200, paddingTop: 20 }}>
          <div className="section-head">
            <div>
              <h2>Deposits, Cashouts, Game IDs & Issue Reports</h2>
              <p>Issue replies go to the player in chat, by email, and as a notification. If the app is installed, the same alert reaches the phone.</p>
            </div>
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            {tickets.length === 0 ? (
              <div className="wallet-panel">No tickets submitted yet.</div>
            ) : (
              tickets.map((t) => (
                <div
                  key={t.ticketId}
                  className="wallet-panel"
                  style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <strong className="mono">{t.ticketId}</strong>
                      <span className={`status-pill ${t.status === 'Processing' ? 'processing' : 'verified'}`}>
                        {t.status}
                      </span>
                      <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>• {t.playerName}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{t.title}</div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{t.subtitle}</div>
                    {t.type === 'issue' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendIssueReply(t.ticketId);
                        }}
                        style={{ display: 'grid', gap: 8, marginTop: 10, maxWidth: 560 }}
                      >
                        <span className="gateway-chip">Issue report</span>
                        {t.adminNote && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                            Last reply: {t.adminNote}
                          </div>
                        )}
                        <textarea
                          className="field-input"
                          rows={3}
                          placeholder="Write the reply. The player gets it in chat, by email, and as a notification."
                          value={issueReplyDraft[t.ticketId] || ''}
                          onChange={(e) =>
                            setIssueReplyDraft((prev) => ({ ...prev, [t.ticketId]: e.target.value }))
                          }
                        />
                        <button type="submit" className="btn-primary" style={{ padding: '8px 14px', fontSize: '0.82rem', justifySelf: 'start' }}>
                          Send reply
                        </button>
                      </form>
                    )}

                    {/* Show Game Name, Game Username & Bonus Breakdown clearly for Admin */}
                    {(t.game || t.gameUser || t.totalCredit) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, fontSize: '0.76rem' }}>
                        {t.game && (
                          <span className="gateway-chip">
                            Game: <strong>{t.game}</strong>
                          </span>
                        )}
                        {t.gameUser && (
                          <span className="gateway-chip mono">
                            Username: <strong style={{ color: '#ffd166' }}>{t.gameUser}</strong>
                          </span>
                        )}
                        {t.senderTag && (
                          <span className="gateway-chip mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            Player tag: <strong style={{ color: '#ffd166' }}>{t.senderTag}</strong>
                            <button
                              type="button"
                              className="msg-act-btn"
                              title="Copy player tag"
                              onClick={() => {
                                navigator.clipboard?.writeText(t.senderTag);
                                setCopiedTicketTag(t.ticketId);
                                setTimeout(() => setCopiedTicketTag(''), 1400);
                              }}
                            >
                              {copiedTicketTag === t.ticketId ? <CheckCircle2 size={12} color="#22c55e" /> : <Copy size={12} />}
                            </button>
                          </span>
                        )}
                        {t.type === 'deposit' && t.totalCredit > 0 && (
                          <span className="gateway-chip mono" style={{ borderColor: 'rgba(34,197,94,0.4)' }}>
                            Paid ${t.amount} + {t.bonusType} (${t.bonusAmount || 0})
                            {t.dailyBonusAmount ? ` + today's bonus ($${t.dailyBonusAmount})` : ''} ={' '}
                            <strong style={{ color: '#4ade80' }}>Credit wallet ${t.totalCredit}</strong>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Clickable Verification Screenshots (Manual Deposit Receipt OR 2 Withdraw Screenshots) */}
                    {(t.receiptScreenshotUrl || t.balanceScreenshotUrl || t.qrScreenshotUrl) && (
                      <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                        {t.receiptScreenshotUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxImg(t.receiptScreenshotUrl)}
                            style={{ textAlign: 'left', padding: 6, borderRadius: 10, background: 'var(--bg-app)', border: '1px solid var(--border-subtle)' }}
                          >
                            <img
                              src={t.receiptScreenshotUrl}
                              alt="Payment Receipt"
                              style={{ width: 96, height: 68, objectFit: 'cover', borderRadius: 7, display: 'block' }}
                            />
                            <span style={{ fontSize: '0.68rem', color: '#ffd166', fontWeight: 600, display: 'flex', gap: 8 }}>
                              <span>
                                {t.type === 'issue'
                                  ? 'Issue Screenshot'
                                  : t.type === 'freeplay'
                                    ? 'Freeplay Screenshot'
                                    : 'Payment Receipt'}
                              </span>
                              <a
                                href={t.receiptScreenshotUrl}
                                download={`${t.ticketId}-receipt.png`}
                                onClick={(e) => e.stopPropagation()}
                                style={{ color: '#38bdf8' }}
                              >
                                Download
                              </a>
                            </span>
                          </button>
                        )}
                        {t.balanceScreenshotUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxImg(t.balanceScreenshotUrl)}
                            style={{ textAlign: 'left', padding: 6, borderRadius: 10, background: 'var(--bg-app)', border: '1px solid var(--border-subtle)' }}
                          >
                            <img
                              src={t.balanceScreenshotUrl}
                              alt="Game Balance"
                              style={{ width: 96, height: 68, objectFit: 'cover', borderRadius: 7, display: 'block' }}
                            />
                            <span style={{ fontSize: '0.68rem', color: '#4ade80', fontWeight: 600 }}>
                              1. Game Balance SS
                            </span>
                          </button>
                        )}
                        {t.qrScreenshotUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxImg(t.qrScreenshotUrl)}
                            style={{ textAlign: 'left', padding: 6, borderRadius: 10, background: 'var(--bg-app)', border: '1px solid var(--border-subtle)' }}
                          >
                            <img
                              src={t.qrScreenshotUrl}
                              alt="Payout QR / Tag"
                              style={{ width: 96, height: 68, objectFit: 'cover', borderRadius: 7, display: 'block' }}
                            />
                            <span style={{ fontSize: '0.68rem', color: '#ffd166', fontWeight: 600 }}>
                              2. Payout Tag / QR SS
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                    {t.type === 'game-id' && t.status === 'Processing' && (
                      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                        {(t.adminNote || t.subtitle) && (
                          <div style={{ fontSize: '0.75rem', color: '#f87171', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.28)', borderRadius: 8, padding: '6px 10px' }}>
                            API Reason: {t.adminNote || t.subtitle}
                          </div>
                        )}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <input
                            className="field-input mono"
                            style={{ width: 170, padding: '7px 10px', fontSize: '0.8rem' }}
                            placeholder="Game Username"
                            value={credDrafts[t.ticketId]?.user || ''}
                            onChange={(e) =>
                              setCredDrafts((prev) => ({
                                ...prev,
                                [t.ticketId]: {
                                  user: e.target.value,
                                  pass: prev[t.ticketId]?.pass || '',
                                },
                              }))
                            }
                          />
                          <input
                            className="field-input mono"
                            style={{ width: 150, padding: '7px 10px', fontSize: '0.8rem' }}
                            placeholder="Game Password"
                            value={credDrafts[t.ticketId]?.pass || ''}
                            onChange={(e) =>
                              setCredDrafts((prev) => ({
                                ...prev,
                                [t.ticketId]: {
                                  user: prev[t.ticketId]?.user || '',
                                  pass: e.target.value,
                                },
                              }))
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {t.game && t.gameUser && (
                      <>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '8px 11px', fontSize: '0.78rem' }}
                          onClick={() => handleCheckPlayerBalance(t.ticketId, t.game, t.gameUser)}
                        >
                          <RefreshCw size={13} />
                          <span>
                            {playerBalLookup[t.ticketId]
                              ? `Bal: $${playerBalLookup[t.ticketId]}`
                              : 'Check Balance'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '8px 11px', fontSize: '0.78rem', color: '#ffd166' }}
                          onClick={() => handleForceOffline(t.game, t.gameUser)}
                        >
                          <Power size={13} />
                          <span>Force Offline</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '8px 12px', fontSize: '0.8rem' }}
                      onClick={() => {
                        setSelectedPlayerId(t.userId);
                        setTab('inbox');
                      }}
                    >
                      <MessageSquare size={14} />
                      Open Player Chat
                    </button>
                    {t.status === 'Processing' && (
                      <>
                        {t.type === 'game-id' && (
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ padding: '8px 12px', fontSize: '0.8rem', color: '#38bdf8', borderColor: 'rgba(56,189,248,0.4)' }}
                            onClick={() => handleAutoCreateTicketId(t.ticketId)}
                          >
                            <RefreshCw size={14} />
                            Auto Create (API)
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ padding: '8px 14px', fontSize: '0.82rem' }}
                          onClick={() =>
                            handleTicketAction(t.ticketId, 'Completed', {
                              gameUser: credDrafts[t.ticketId]?.user,
                              gamePassword: credDrafts[t.ticketId]?.pass,
                            })
                          }
                        >
                          <CheckCircle2 size={15} />
                          {t.type === 'game-id' ? 'Send Credentials & Approve' : 'Resolve & Notify'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '8px 14px', fontSize: '0.82rem', color: '#ef4444' }}
                          onClick={() => handleTicketAction(t.ticketId, 'Rejected')}
                        >
                          <XCircle size={15} />
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        </div>
      )}

      {/* TAB 3: GAMES & PLUGGABLE GAME APIs */}
      {tab === 'games' && (() => {
        const addedSlugs = new Set(games.map((g) => String(g.slug || '').toLowerCase()));
        const availablePresets = GAME_API_PRESETS.filter((p) => !addedSlugs.has(p.slug));
        const activeMeta = editingGame ? resolvePresetForGame(editingGame) : null;

        return (
        <div className="admin-scroll-body">
          <div className="games-container" style={{ maxWidth: 1200, paddingTop: 20 }}>
          <div className="section-head">
            <div>
              <h2>Games &amp; Pluggable Game APIs</h2>
              <p>Connect Juwa, Game Vault, Vegas Sweep, Fire Kirin, Cash Frenzy, Cash Machine, Lucky Stars, Mafia, Mr. All In One, Noble, or Vegas Roll with each game&apos;s required credentials.</p>
            </div>
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '9px 15px', fontSize: '0.84rem' }}
              onClick={() => openAddGameFromPreset()}
            >
              <Gamepad2 size={15} />
              <span>+ Add Game with API</span>
            </button>
          </div>

          {availablePresets.length > 0 && (
            <div
              className="wallet-panel"
              style={{ marginBottom: 18, padding: '14px 16px' }}
            >
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                ⚡ 1-Click Quick Add from Your API Docs (Auto Poster + Protocol Pre-filled)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {availablePresets.map((preset) => (
                  <button
                    key={preset.slug}
                    type="button"
                    className="btn-secondary"
                    style={{
                      padding: '7px 12px',
                      fontSize: '0.8rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                    onClick={() => openAddGameFromPreset(preset)}
                  >
                    <img
                      src={preset.poster}
                      alt=""
                      style={{ width: 20, height: 26, borderRadius: 4, objectFit: 'cover' }}
                    />
                    <span>+ {preset.name}</span>
                    <span className="mono" style={{ fontSize: '0.68rem', opacity: 0.7 }}>
                      ({terminalVendorTag(preset.provider, preset.authMode)})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {games.length === 0 ? (
            <div className="wallet-panel" style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text-muted)' }}>
              No games added yet. Click <strong>+ Add Game with API</strong> or pick a preset above to connect your first game.
            </div>
          ) : (
            <div className="admin-api-grid">
              {games.map((g) => {
                const meta = resolvePresetForGame(g);
                return (
                <div key={g.slug} className="admin-api-card">
                  {g.imageUrl ? (
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '3 / 4',
                        borderRadius: 10,
                        overflow: 'hidden',
                        marginBottom: 10,
                        background: 'var(--bg-surface-soft)',
                      }}
                    >
                      <img
                        src={gamePosterUrl(g.imageUrl, posterPreviewBust)}
                        alt={`${g.name} poster`}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    </div>
                  ) : null}
                  <div className="admin-api-card-top">
                    <div className="admin-api-icon">
                      <Gamepad2 size={18} color="#ffd166" />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: '0.98rem', fontFamily: 'var(--font-display)' }}>
                          {g.name}
                        </strong>
                        <span
                          className={`status-pill ${
                            !g.apiConfig?.isConnected
                              ? 'processing'
                              : agentLiveCheck[g.slug] === 'fail'
                                ? 'urgent'
                                : agentLiveCheck[g.slug] === 'ok'
                                  ? 'verified'
                                  : 'processing'
                          }`}
                          title={
                            g.apiConfig?.isConnected
                              ? agentLiveCheck[g.slug] === 'fail'
                                ? 'Credentials saved but last live API check failed'
                                : agentLiveCheck[g.slug] === 'ok'
                                  ? 'Live API check succeeded'
                                  : 'API enabled — tap Store Bal to verify live connection'
                              : 'Manual processing mode'
                          }
                        >
                          {!g.apiConfig?.isConnected
                            ? 'Manual Mode'
                            : agentLiveCheck[g.slug] === 'fail'
                              ? 'Live check failed'
                              : agentLiveCheck[g.slug] === 'ok'
                                ? 'Live API OK'
                                : 'API enabled'}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {g.category || 'Gaming Platform'} • Min ${g.minDeposit || 5} •{' '}
                        {terminalVendorTag(g.apiConfig?.provider, meta.authMode)}
                      </div>
                    </div>
                  </div>

                  <div className="admin-api-meta">
                    <div className="admin-api-meta-row">
                      <span>Endpoint</span>
                      <code className="mono">{g.apiConfig?.baseUrl || 'Manual Game'}</code>
                    </div>
                    <div className="admin-api-meta-row">
                      <span>{meta.idLabel.split(' (')[0]}</span>
                      <code className="mono">{g.apiConfig?.agentId || 'Set in .env / modal'}</code>
                    </div>
                    {agentBalances[g.slug] !== undefined && (
                      <div className="admin-api-meta-row">
                        <span>Live Store Balance</span>
                        <strong className="mono" style={{ color: '#4ade80' }}>
                          {agentBalances[g.slug]}
                        </strong>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ flex: 1, padding: '10px 10px', fontSize: '0.8rem' }}
                      onClick={() => {
                        const isKnown = GAME_API_PRESETS.some(
                          (p) => p.provider === (g.apiConfig?.provider || '') || p.slug === g.slug
                        );
                        setShowGameSecret(false);
                        setGameTestStatus(null);
                        setShowGameAdvanced(!isKnown);
                        setEditingGame(JSON.parse(JSON.stringify(g)));
                      }}
                    >
                      <Plug size={14} />
                      <span>Configure</span>
                    </button>
                    {g.apiConfig?.isConnected && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '10px 10px', fontSize: '0.8rem', color: '#4ade80' }}
                        onClick={() => handleCheckAgentBalance(g.slug, g.name)}
                      >
                        <RefreshCw size={14} />
                        <span>Store Bal</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-secondary"
                      title="Delete game"
                      style={{ padding: '10px 10px', fontSize: '0.8rem', color: '#dc2626' }}
                      onClick={() => handleDeleteGame(g)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {editingGame && activeMeta && (() => {
            const isPresetGame = GAME_API_PRESETS.some(
              (p) => p.provider === (editingGame.apiConfig?.provider || activeMeta.provider)
            );
            const showFullFields = !isPresetGame || showGameAdvanced || activeMeta.authMode === 'manual';

            return (
            <div
              className="admin-form-modal-backdrop"
              onClick={(e) => {
                if (e.target === e.currentTarget) setEditingGame(null);
              }}
              role="presentation"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const slug = gameSlugFromDraft(editingGame);
                  editingGame.slug = slug;
                  editingGame.initials = (editingGame.name || 'GS').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'GS';
                  handleSaveGameApi(e);
                }}
                className="wallet-panel admin-form-modal-panel"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 style={{ fontFamily: 'var(--font-display)', marginBottom: 14 }}>
                  {editingGame.isNew
                    ? editingGame.name
                      ? `Connect ${editingGame.name} API`
                      : 'Add New API-Connected Game'
                    : `Configure ${editingGame.name}`}
                </h3>

                <div className="field-group">
                  <label className="field-label">Game / API Protocol Preset</label>
                  <select
                    className="field-input"
                    value={editingGame.apiConfig?.provider || activeMeta.provider}
                    onChange={(e) => {
                      const val = e.target.value;
                      setGameTestStatus(null);
                      const chosen = GAME_API_PRESETS.find((p) => p.provider === val);
                      if (chosen) {
                        const prevPreset = GAME_API_PRESETS.find(
                          (p) => p.provider === editingGame.apiConfig?.provider
                        );
                        const shouldReplaceMeta =
                          editingGame.isNew || !editingGame.name || editingGame.name === prevPreset?.name;
                        setShowGameAdvanced(false);
                        setEditingGame({
                          ...editingGame,
                          name: shouldReplaceMeta ? chosen.name : editingGame.name,
                          slug: editingGame.isNew ? chosen.slug : editingGame.slug,
                          category: shouldReplaceMeta ? chosen.category : editingGame.category,
                          accentFrom: chosen.accentFrom,
                          accentTo: chosen.accentTo,
                          imageUrl:
                            !editingGame.imageUrl || editingGame.imageUrl === prevPreset?.poster
                              ? chosen.poster
                              : editingGame.imageUrl,
                          downloadUrl:
                            !editingGame.downloadUrl || editingGame.downloadUrl === prevPreset?.downloadUrl
                              ? chosen.downloadUrl
                              : editingGame.downloadUrl,
                          playerLink:
                            !editingGame.playerLink && chosen.playerLink
                              ? chosen.playerLink
                              : editingGame.playerLink,
                          apiConfig: {
                            ...editingGame.apiConfig,
                            provider: chosen.provider,
                            baseUrl: chosen.baseUrl,
                            isConnected: true,
                          },
                        });
                      } else {
                        const gen = GENERIC_PROTOCOLS.find((g) => g.provider === val);
                        setShowGameAdvanced(true);
                        setEditingGame({
                          ...editingGame,
                          apiConfig: {
                            ...editingGame.apiConfig,
                            provider: val,
                            isConnected: gen?.authMode !== 'manual',
                          },
                        });
                      }
                    }}
                  >
                    <optgroup label="Pre-configured API Games (Docs Included)">
                      {GAME_API_PRESETS.map((p) => (
                        <option key={p.provider} value={p.provider}>
                          {p.name} ({p.authMode === 'agent-jwt' ? 'Agent Login + Bearer JWT' : p.authMode === 'firekirin' ? 'Fire Kirin .ashx Sign' : p.authMode === 'yolo' ? 'YOLO Sanctum Bearer' : p.authMode === 'fastapi' ? 'FastApi AppID+MD5' : 'Juwa MD5'})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Custom / Generic Protocols">
                      {GENERIC_PROTOCOLS.map((g) => (
                        <option key={g.provider} value={g.provider}>
                          {g.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {isPresetGame && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--bg-surface-soft)',
                      border: '1px solid var(--border-subtle)',
                      marginBottom: 12,
                    }}
                  >
                    {(editingGame.imageUrl || activeMeta.poster) && (
                      <img
                        key={posterPreviewBust}
                        src={gamePosterUrl(editingGame.imageUrl || activeMeta.poster, posterPreviewBust)}
                        alt={editingGame.name}
                        style={{ width: 46, height: 60, objectFit: 'cover', borderRadius: 7, flexShrink: 0 }}
                      />
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{editingGame.name}</div>
                      <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {editingGame.apiConfig?.baseUrl || 'Manual'}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#4ade80', marginTop: 2 }}>
                        Poster &amp; API Endpoint auto-configured
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '6px 10px', fontSize: '0.72rem', flexShrink: 0 }}
                      onClick={() => setShowGameAdvanced((v) => !v)}
                    >
                      {showGameAdvanced ? 'Hide Extras' : 'Edit Poster / Links'}
                    </button>
                  </div>
                )}

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(59, 130, 246, 0.1)',
                    border: '1px solid rgba(59, 130, 246, 0.25)',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    marginBottom: 12,
                  }}
                >
                  {activeMeta.helperText}
                </div>

                {activeMeta.authMode !== 'manual' && (
                  <>
                    <div className="field-group">
                      <label className="field-label">{activeMeta.idLabel}</label>
                      <input
                        className="field-input mono"
                        placeholder={activeMeta.idPlaceholder}
                        value={editingGame.apiConfig?.agentId || ''}
                        onChange={(e) => {
                          setGameTestStatus(null);
                          setEditingGame({
                            ...editingGame,
                            apiConfig: { ...editingGame.apiConfig, agentId: e.target.value },
                          });
                        }}
                        required={Boolean(editingGame.apiConfig?.isConnected)}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">{activeMeta.secretLabel}</label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          className="field-input mono"
                          style={{ flex: 1 }}
                          type={showGameSecret ? 'text' : 'password'}
                          autoComplete="off"
                          placeholder={activeMeta.secretPlaceholder}
                          value={editingGame.apiConfig?.apiSecret || editingGame.apiConfig?.apiKey || ''}
                          onChange={(e) => {
                            setGameTestStatus(null);
                            setEditingGame({
                              ...editingGame,
                              apiConfig: {
                                ...editingGame.apiConfig,
                                apiSecret: e.target.value,
                                apiKey: e.target.value,
                              },
                            });
                          }}
                          required={Boolean(editingGame.apiConfig?.isConnected)}
                        />
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '0 10px' }}
                          title={showGameSecret ? 'Hide secret' : 'Show secret'}
                          onClick={() => setShowGameSecret((v) => !v)}
                        >
                          {showGameSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {showFullFields && (
                  <>
                    {activeMeta.authMode !== 'manual' && (
                      <div className="field-group">
                        <label className="field-label">API Base URL</label>
                        <input
                          className="field-input mono"
                          placeholder="https://agentserver..."
                          value={editingGame.apiConfig?.baseUrl || ''}
                          onChange={(e) => {
                            setGameTestStatus(null);
                            setEditingGame({
                              ...editingGame,
                              apiConfig: { ...editingGame.apiConfig, baseUrl: e.target.value },
                            });
                          }}
                          required={Boolean(editingGame.apiConfig?.isConnected)}
                        />
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="field-group">
                        <label className="field-label">Game Name</label>
                        <input
                          className="field-input"
                          placeholder="e.g. Cash Frenzy"
                          value={editingGame.name || ''}
                          onChange={(e) => setEditingGame({ ...editingGame, name: e.target.value })}
                          required
                        />
                      </div>
                      <div className="field-group">
                        <label className="field-label">Category &amp; Min ($)</label>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <select
                            className="field-input"
                            value={editingGame.category || 'Hot'}
                            onChange={(e) => setEditingGame({ ...editingGame, category: e.target.value })}
                          >
                            <option value="Hot">Hot</option>
                            <option value="Slots">Slots</option>
                            <option value="Fish Tables">Fish Tables</option>
                            <option value="Sweeps">Sweeps</option>
                          </select>
                          <input
                            className="field-input mono"
                            type="number"
                            min={1}
                            style={{ width: 70 }}
                            value={editingGame.minDeposit ?? 5}
                            onChange={(e) =>
                              setEditingGame({ ...editingGame, minDeposit: Math.max(1, Number(e.target.value) || 5) })
                            }
                          />
                        </div>
                      </div>
                    </div>

                    <div className="field-group">
                      <label className="field-label">Lobby poster (auto-assigned or upload custom)</label>
                      {(editingGame.imageUrl || activeMeta.poster) ? (
                        <img
                          key={posterPreviewBust}
                          src={gamePosterUrl(editingGame.imageUrl || activeMeta.poster, posterPreviewBust)}
                          alt="Poster preview"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                          onLoad={(e) => {
                            (e.target as HTMLImageElement).style.display = 'block';
                          }}
                          style={{
                            width: '100%',
                            maxHeight: 200,
                            objectFit: 'cover',
                            borderRadius: 10,
                            marginBottom: 8,
                            border: '1px solid var(--border-subtle)',
                          }}
                        />
                      ) : null}
                      <input
                        className="field-input mono"
                        placeholder="Auto-assigned from game preset, or upload below"
                        value={editingGame.imageUrl || ''}
                        onChange={(e) => setEditingGame({ ...editingGame, imageUrl: e.target.value })}
                      />
                      <input
                        ref={gamePosterInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        style={{ display: 'none' }}
                        onChange={(e) => handleUploadGamePoster(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ width: '100%', marginTop: 8, padding: '8px 12px', fontSize: '0.8rem' }}
                        disabled={posterUploading}
                        onClick={() => gamePosterInputRef.current?.click()}
                      >
                        <ImagePlus size={14} />
                        <span>{posterUploading ? 'Uploading…' : 'Upload Custom Poster Image'}</span>
                      </button>
                    </div>

                    <div className="field-group">
                      <label className="field-label">App download link (optional)</label>
                      <input
                        className="field-input"
                        placeholder="https://..."
                        value={editingGame.downloadUrl || ''}
                        onChange={(e) => setEditingGame({ ...editingGame, downloadUrl: e.target.value })}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label">Player web link (optional)</label>
                      <input
                        className="field-input"
                        placeholder="https://play.example.com"
                        value={editingGame.playerLink || ''}
                        onChange={(e) => setEditingGame({ ...editingGame, playerLink: e.target.value })}
                      />
                    </div>
                  </>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: '0.86rem' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(editingGame.apiConfig?.isConnected)}
                    onChange={(e) =>
                      setEditingGame({
                        ...editingGame,
                        apiConfig: { ...editingGame.apiConfig, isConnected: e.target.checked },
                      })
                    }
                  />
                  Enable Live API Calls (uncheck for Manual Admin Queue)
                </label>

                {gameTestStatus && (
                  <div
                    style={{
                      padding: '9px 12px',
                      borderRadius: 9,
                      marginBottom: 12,
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      background: gameTestStatus.ok ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.14)',
                      color: gameTestStatus.ok ? '#4ade80' : '#f87171',
                      border: `1px solid ${gameTestStatus.ok ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
                    }}
                  >
                    {gameTestStatus.text}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {activeMeta.authMode !== 'manual' && Boolean(editingGame.apiConfig?.isConnected) && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={testingGameApi}
                        onClick={handleTestGameConnection}
                      >
                        <RefreshCw size={14} />
                        <span>{testingGameApi ? 'Testing...' : 'Test Balance'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={testingGameApi}
                        onClick={handleTestCreateGameId}
                      >
                        <span>{testingGameApi ? 'Testing...' : 'Test Create ID'}</span>
                      </button>
                    </>
                  )}
                  <button type="submit" className="btn-primary" style={{ flex: 1 }}>
                    {activeMeta.authMode === 'manual' ? 'Save Manual Game' : 'Save & Connect API'}
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => setEditingGame(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
            );
          })()}
        </div>
        </div>
        );
      })()}

      {/* TAB 4: PAYMENT GATEWAY APIs */}
      {tab === 'gateways' && (
        <div className="admin-scroll-body">
          <div className="games-container" style={{ maxWidth: 1200, paddingTop: 20 }}>
          <div className="section-head">
            <div>
              <h2>Payment Gateways (TapTapUp + Manual)</h2>
              <p>Add manual gateways like Chime/Zelle or control which methods allow Withdrawals.</p>
            </div>
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '9px 15px', fontSize: '0.84rem' }}
              onClick={() =>
                setEditingGateway({
                  slug: '',
                  name: '',
                  handle: '',
                  badge: 'Manual Verify',
                  eta: '2–5 mins',
                  minAmount: 10,
                  maxAmount: 2500,
                  fee: '0% Fee',
                  supportsDeposit: true,
                  supportsWithdraw: true,
                  enabled: true,
                  apiConfig: {
                    provider: 'manual',
                    baseUrl: '',
                    apiKey: '',
                    webhookSecret: '',
                    isConnected: false,
                  },
                })
              }
            >
              <Landmark size={15} />
              <span>+ Add Manual Payment</span>
            </button>
          </div>

          <div className="admin-api-grid">
            {gateways.map((gw) => {
              const apiMethod = isApiGateway(gw);
              const visible = gw.enabled !== false;
              return (
              <div key={gw.slug} className="admin-api-card" style={{ opacity: visible ? 1 : 0.55 }}>
                <div className="admin-api-card-top">
                  <div className="admin-api-icon">
                    <Landmark size={18} color="#22c55e" />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: '0.96rem', fontFamily: 'var(--font-display)' }}>
                        {gw.name}
                      </strong>
                      <span className={`status-pill ${visible ? 'verified' : 'processing'}`}>
                        {visible ? (apiMethod ? 'Live API' : 'Showing') : 'Hidden'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {apiMethod ? 'API method • hide or show only' : 'Manual method • edit, hide, or delete'}
                    </div>
                  </div>
                </div>

                <div className="admin-api-meta">
                  <div className="admin-api-meta-row">
                    <span>Handle / Rail</span>
                    <code className="mono">{gw.handle}</code>
                  </div>
                  <div className="admin-api-meta-row">
                    <span>Limits</span>
                    <code className="mono">
                      ${gw.minAmount ?? 1} – ${(gw.maxAmount ?? 10000).toLocaleString()}
                    </code>
                  </div>
                  <div className="admin-api-meta-row">
                    <span>Supports</span>
                    <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                      {gw.supportsDeposit ? 'Deposit' : ''}
                      {gw.supportsDeposit && gw.supportsWithdraw ? ' • ' : ''}
                      {gw.supportsWithdraw ? 'Withdraw' : ''}
                    </span>
                  </div>
                  {gw.directPaymentLink && (
                    <div className="admin-api-meta-row">
                      <span>Pay link</span>
                      <a href={gw.directPaymentLink} target="_blank" rel="noreferrer" style={{ color: '#38bdf8', fontSize: '0.74rem' }}>
                        Open
                      </a>
                    </div>
                  )}
                  {gw.qrImageUrl && (
                    <img src={gw.qrImageUrl} alt="" style={{ width: 56, height: 56, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 3 }} />
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ flex: 1, padding: '10px 12px', fontSize: '0.8rem' }}
                    onClick={() => handleToggleGateway(gw)}
                  >
                    {visible ? 'Hide' : 'Show'}
                  </button>
                  {!apiMethod && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ flex: 1, padding: '10px 12px', fontSize: '0.8rem' }}
                        onClick={() => setEditingGateway(JSON.parse(JSON.stringify(gw)))}
                      >
                        <Pencil size={14} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '10px 12px', fontSize: '0.8rem', color: '#dc2626' }}
                        onClick={() => handleDeleteGateway(gw)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
              );
            })}
          </div>

          {editingGateway && (
            <div
              className="admin-form-modal-backdrop admin-form-modal-backdrop--dark"
              onClick={(e) => {
                if (e.target === e.currentTarget) setEditingGateway(null);
              }}
              role="presentation"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editingGateway.slug) {
                    editingGateway.slug = editingGateway.name
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-');
                  }
                  handleSaveGatewayApi(e);
                }}
                className="wallet-panel admin-form-modal-panel"
                style={{ maxWidth: 480 }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3 style={{ fontFamily: 'var(--font-display)', marginBottom: 14 }}>
                  {editingGateway.slug ? `Edit — ${editingGateway.name}` : 'Add Manual Payment'}
                </h3>
                <div className="field-group">
                  <label className="field-label">Payment name</label>
                  <input
                    className="field-input"
                    placeholder="e.g. Chime"
                    value={editingGateway.name || ''}
                    onChange={(e) => setEditingGateway({ ...editingGateway, name: e.target.value })}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Chime / payment tag</label>
                  <input
                    className="field-input mono"
                    placeholder="e.g. $GameStrike-Chime"
                    value={editingGateway.handle || ''}
                    onChange={(e) => setEditingGateway({ ...editingGateway, handle: e.target.value })}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Direct payment link</label>
                  <input
                    className="field-input"
                    placeholder="https://your-pay-link"
                    value={editingGateway.directPaymentLink || ''}
                    onChange={(e) =>
                      setEditingGateway({ ...editingGateway, directPaymentLink: e.target.value.trim() })
                    }
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">QR code image</label>
                  <input
                    className="field-input"
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setEditingGateway({ ...editingGateway, qrImageUrl: reader.result });
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                  {editingGateway.qrImageUrl && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                      <img
                        src={editingGateway.qrImageUrl}
                        alt="QR preview"
                        style={{ width: 72, height: 72, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 4 }}
                      />
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '0.74rem' }}
                        onClick={() => setEditingGateway({ ...editingGateway, qrImageUrl: '' })}
                      >
                        Remove QR
                      </button>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 16, marginBottom: 16, fontSize: '0.84rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editingGateway.supportsDeposit)}
                      onChange={(e) =>
                        setEditingGateway({ ...editingGateway, supportsDeposit: e.target.checked })
                      }
                    />
                    Allow Deposits
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={Boolean(editingGateway.supportsWithdraw)}
                      onChange={(e) =>
                        setEditingGateway({ ...editingGateway, supportsWithdraw: e.target.checked })
                      }
                    />
                    Allow Withdrawals
                  </label>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn-primary" style={{ flex: 1 }}>Save Gateway</button>
                  <button type="button" className="btn-secondary" onClick={() => setEditingGateway(null)}>Cancel</button>
                </div>
              </form>
            </div>
          )}
        </div>
        </div>
      )}

      {/* TAB 5: BONUS & WITHDRAWAL RULES SETTINGS */}
      {tab === 'rules' && (
        <div className="admin-scroll-body">
          <div className="games-container admin-rules-wrap">
            <div className="wallet-panel">
              <h2 style={{ fontFamily: 'var(--font-display)', marginBottom: 6 }}>
                Bonus Percentages &amp; Withdrawal Multiplier Rules
              </h2>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', marginBottom: 20 }}>
                Welcome is the first deposit, regular is every deposit after that, and referral is paid once to the inviter when that player's deposit succeeds.
              </p>

              <form onSubmit={handleSaveRules}>
                <div className="admin-rules-grid">
                  <div className="field-group">
                    <label className="field-label">Welcome Bonus % (1st Deposit Only)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      max={500}
                      value={rules.welcomeBonusPercent}
                      onChange={(e) =>
                        setRules({ ...rules, welcomeBonusPercent: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Regular Reload Bonus % (2nd+ Deposits)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      max={500}
                      value={rules.regularBonusPercent}
                      onChange={(e) =>
                        setRules({ ...rules, regularBonusPercent: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Today's bonus % (changes daily)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      value={rules.dailyBonusPercent || 0}
                      onChange={(e) =>
                        setRules({ ...rules, dailyBonusPercent: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Today's bonus name</label>
                    <input
                      className="field-input"
                      value={rules.dailyBonusLabel || ''}
                      onChange={(e) => setRules({ ...rules, dailyBonusLabel: e.target.value })}
                    />
                  </div>
                  <div className="field-group admin-rules-span">
                    <label className="field-label">Top marquee text (today's offer)</label>
                    <input
                      className="field-input"
                      maxLength={180}
                      value={rules.dailyOfferText || ''}
                      onChange={(e) => setRules({ ...rules, dailyOfferText: e.target.value })}
                      placeholder="Today's offer is live — extra bonus on your next deposit"
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">One-time freeplay amount ($)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      value={rules.freeplayAmount || 0}
                      onChange={(e) =>
                        setRules({ ...rules, freeplayAmount: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Total deposit $ required for each extra freeplay (after the first)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={1}
                      step="0.01"
                      value={rules.freeplayDepositAmountRequired ?? rules.freeplayDepositsBetweenClaims ?? 15}
                      onChange={(e) => {
                        const v = Math.max(1, Number(e.target.value) || 15);
                        setRules({
                          ...rules,
                          freeplayDepositAmountRequired: v,
                          freeplayDepositsBetweenClaims: v,
                        });
                      }}
                    />
                  </div>
                  <div className="field-group admin-rules-span">
                    <label className="field-label">Freeplay Hostinger emails</label>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem', margin: '0 0 8px' }}>
                      The freeplay email is sent from one of these mailboxes. It only sends after that mailbox password is saved.
                    </p>
                    <div style={{ display: 'grid', gap: 8 }}>
                      {Array.from({ length: 5 }, (_, index) => {
                        const saved = Array.isArray(rules.freeplayMailboxes) ? rules.freeplayMailboxes : [];
                        const legacy = String(rules.freeplayFromEmails || '')
                          .split(/[\n,;]+/)
                          .map((item) => item.trim())
                          .filter((item) => item.includes('@'));
                        const row = saved[index] || { email: legacy[index] || '', password: '' };
                        const updateRow = (patch: { email?: string; password?: string }) => {
                          const next = Array.from({ length: 5 }, (_, i) => {
                            const current = saved[i] || { email: legacy[i] || '', password: '' };
                            return i === index ? { ...current, ...patch } : current;
                          });
                          setRules({
                            ...rules,
                            freeplayMailboxes: next,
                            freeplayFromEmails: next.map((item) => item.email).filter(Boolean).join('\n'),
                          });
                        };
                        return (
                          <div key={index} className="admin-mailbox-row">
                            <input
                              className="field-input"
                              placeholder={`promo${index + 1}@gamestrike.io`}
                              value={row.email || ''}
                              onChange={(e) => updateRow({ email: e.target.value })}
                              autoComplete="off"
                            />
                            <input
                              className="field-input"
                              type="password"
                              placeholder="Hostinger password"
                              value={row.password || ''}
                              onChange={(e) => updateRow({ password: e.target.value })}
                              autoComplete="new-password"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="field-group">
                    <label className="field-label">Referral bonus % (once, to the inviter, on a successful deposit)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      max={100}
                      value={rules.referralBonus ?? 10}
                      onChange={(e) =>
                        setRules({ ...rules, referralBonus: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Freeplay minimum game balance ($)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      value={rules.freeplayMinGameBalance ?? 120}
                      onChange={(e) =>
                        setRules({ ...rules, freeplayMinGameBalance: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Freeplay cashout % of that game balance</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={0}
                      max={100}
                      value={rules.freeplayCashoutPercent ?? 10}
                      onChange={(e) =>
                        setRules({ ...rules, freeplayCashoutPercent: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Min Withdraw Multiplier (x of Last Load + Bonus)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      step="0.5"
                      min={1}
                      max={20}
                      value={rules.withdrawMultiplier}
                      onChange={(e) =>
                        setRules({ ...rules, withdrawMultiplier: Number(e.target.value) || 1 })
                      }
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label">Fallback Min Withdraw ($)</label>
                    <input
                      className="field-input mono"
                      type="number"
                      min={1}
                      value={rules.minWithdrawFallback}
                      onChange={(e) =>
                        setRules({ ...rules, minWithdrawFallback: Number(e.target.value) || 10 })
                      }
                    />
                  </div>
                </div>

                <div className="ticket-mini" style={{ marginBottom: 16, padding: 12, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Example: If a new player deposits <strong>$20</strong>, they get{' '}
                  <strong style={{ color: '#ffd166' }}>+{rules.welcomeBonusPercent}%</strong> ={' '}
                  <strong>${(20 + (20 * rules.welcomeBonusPercent) / 100).toFixed(2)} Total Load</strong>. Minimum withdrawal required will be{' '}
                  <strong style={{ color: '#4ade80' }}>
                    ${((20 + (20 * rules.welcomeBonusPercent) / 100) * rules.withdrawMultiplier).toFixed(2)}
                  </strong>{' '}
                  ({rules.withdrawMultiplier}x). On their 2nd deposit, they get{' '}
                  <strong>+{rules.regularBonusPercent}%</strong> Regular Bonus. If someone invited them, that person gets{' '}
                  <strong>{rules.referralBonus ?? 10}%</strong> of this deposit once, in their own wallet.
                </div>

                <button type="submit" className="btn-primary" style={{ width: '100%' }}>
                  Save Bonus &amp; Withdrawal Rules
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: LOCK-SCREEN PUSH NOTIFICATIONS BROADCAST */}
      {tab === 'push' && (
        <div className="admin-scroll-body">
          <div className="games-container" style={{ maxWidth: 700, paddingTop: 20 }}>
          <div className="wallet-panel">
            <h2 style={{ fontFamily: 'var(--font-display)', marginBottom: 6 }}>
              Send Lock-Screen Push Notification
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginBottom: 18 }}>
              Sends only to the player you pick (their registered phone/browser). Use “all players” only for
              marketing broadcasts.
            </p>

            {pushStatus && (
              <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(16,185,129,0.14)', color: 'var(--gs-emerald)', fontSize: '0.84rem', fontWeight: 600, marginBottom: 14 }}>
                {pushStatus}
              </div>
            )}

            <form onSubmit={handleBroadcastPush}>
              <div className="field-group">
                <label className="field-label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="checkbox"
                    checked={pushBroadcastAll}
                    onChange={(e) => setPushBroadcastAll(e.target.checked)}
                  />
                  Send to all players (marketing broadcast)
                </label>
              </div>
              {!pushBroadcastAll && (
                <div className="field-group">
                  <label className="field-label">Player</label>
                  <select
                    className="field-input"
                    value={pushTargetUserId}
                    onChange={(e) => setPushTargetUserId(e.target.value)}
                    required={!pushBroadcastAll}
                  >
                    <option value="">Select player…</option>
                    {players.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name || p.contact || p._id}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="field-group">
                <label className="field-label">Notification Title</label>
                <input className="field-input" value={pushTitle} onChange={(e) => setPushTitle(e.target.value)} required />
              </div>
              <div className="field-group">
                <label className="field-label">Message Body</label>
                <textarea
                  className="field-input"
                  rows={3}
                  value={pushBody}
                  onChange={(e) => setPushBody(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn-primary" style={{ width: '100%' }}>
                <BellRing size={16} />
                <span>
                  {pushBroadcastAll ? 'Send marketing push to all players' : 'Send push to this player only'}
                </span>
              </button>
            </form>
          </div>
        </div>
        </div>
      )}
      </div>
      {lightboxImg && (
        <div
          className="cashier-backdrop"
          style={{ zIndex: 120 }}
          onClick={() => setLightboxImg(null)}
        >
          <div style={{ maxWidth: '90vw', maxHeight: '88vh', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
            <img
              src={lightboxImg}
              alt="Verification Screenshot"
              style={{ maxWidth: '90vw', maxHeight: '84vh', borderRadius: 14, border: '2px solid rgba(255,209,102,0.5)' }}
            />
            <button
              type="button"
              className="btn-secondary"
              style={{ marginTop: 10, width: '100%' }}
              onClick={() => {
                const a = document.createElement('a');
                a.href = lightboxImg;
                a.download = 'payment-receipt.png';
                document.body.appendChild(a);
                a.click();
                a.remove();
              }}
            >
              <Download size={14} /> Download screenshot
            </button>
            <button
              type="button"
              className="btn-primary"
              style={{ marginTop: 10, width: '100%' }}
              onClick={() => setLightboxImg(null)}
            >
              Close Screenshot
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

