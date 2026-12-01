import { GameItem, PaymentGateway, ThreadId } from '../types';

// Static games removed — games are loaded dynamically from MongoDB (/api/games)
export const GAMES_CATALOG: GameItem[] = [];

/** TapTapUp auto-checkout slugs (must match server seed gateways). */
export const AUTO_CHECKOUT_GATEWAY_IDS = [
  'cashapp',
  'applepay',
  'googlepay',
  'credit',
  'coinbase',
  'paypal',
  'chime-instant',
  'wallet',
] as const;

export function isAutoCheckoutGateway(id?: string | null): boolean {
  const key = String(id || '').toLowerCase();
  return (AUTO_CHECKOUT_GATEWAY_IDS as readonly string[]).includes(key);
}

/** Player-facing deposit methods (no bundled "All Methods", no disabled gateways). */
export function filterDepositGateways(gateways: PaymentGateway[]): PaymentGateway[] {
  return gateways.filter(
    (g) =>
      g.supportsDeposit !== false &&
      g.enabled !== false &&
      g.id !== 'taptapup' &&
      g.id !== 'cashtap'
  );
}

export function defaultDepositGatewayId(gateways: PaymentGateway[]): string {
  const list = filterDepositGateways(gateways);
  return list[0]?.id || 'cashapp';
}

// TapTapUp automated checkout (https://taptapup.com/developers/docs/)
export const PAYMENT_GATEWAYS: PaymentGateway[] = [
  {
    id: 'cashapp',
    name: 'Cash App',
    handle: 'TapTapUp — Cash App',
    badge: 'Instant',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 500,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: true,
    color: '#10B981',
  },
  {
    id: 'applepay',
    name: 'Apple Pay',
    handle: 'TapTapUp — Apple Pay',
    badge: 'Wallet',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 200,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#2563EB',
  },
  {
    id: 'googlepay',
    name: 'Google Pay',
    handle: 'TapTapUp — Google Pay',
    badge: 'Wallet',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 200,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#4285F4',
  },
  {
    id: 'credit',
    name: 'Credit / Debit Card',
    handle: 'TapTapUp — Card Checkout',
    badge: 'Card',
    eta: 'Instant Auto',
    minAmount: 5,
    maxAmount: 100,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#7C3AED',
  },
  {
    id: 'paypal',
    name: 'PayPal',
    handle: 'TapTapUp — PayPal',
    badge: 'PayPal',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 100,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#003087',
  },
  {
    id: 'chime-instant',
    name: 'Chime (Instant)',
    handle: 'TapTapUp — Chime Checkout',
    badge: 'Chime Auto',
    eta: 'Instant Auto',
    minAmount: 2,
    maxAmount: 500,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: false,
    color: '#22C55E',
  },
  {
    id: 'wallet',
    name: 'Bitcoin (BTC)',
    handle: 'TapTapUp — BTC Lightning',
    badge: 'Crypto',
    eta: 'Instant Auto',
    minAmount: 5,
    maxAmount: 500,
    fee: 'Auto Settlement',
    supportsDeposit: true,
    supportsWithdraw: true,
    color: '#06B6D4',
  },
];

const KNOWN_METHOD_NAMES: Record<string, string> = {
  taptapup: 'All Methods',
  cashapp: 'Cash App',
  applepay: 'Apple Pay',
  googlepay: 'Google Pay',
  credit: 'Credit / Debit Card',
  coinbase: 'Card, Bank or Apple Pay',
  paypal: 'PayPal',
  'chime-instant': 'Chime (Instant)',
  wallet: 'Bitcoin (BTC)',
  chime: 'Chime (Manual)',
};

export function paymentMethodName(gateway?: { id?: string; name?: string } | string | null): string {
  if (!gateway) return 'Payment';
  if (typeof gateway === 'string') return stripProviderLabel(gateway);
  const known = KNOWN_METHOD_NAMES[(gateway.id || '').toLowerCase()];
  if (known) return known;
  return stripProviderLabel(gateway.name || '');
}

function stripProviderLabel(raw: string): string {
  const name = raw
    .replace(/\s*[([{][^)\]}]*(?:cash\s*tap|api|manual\s*verify)[^)\]}]*[)\]}]/gi, '')
    .replace(/\b(via\s+)?(cash\s*tap|taptapup)(\s+checkout|\s+api)?\b/gi, '')
    .replace(/\b(g\s*)?api\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,–—-]+|[\s,–—-]+$/g, '')
    .trim();
  return name || raw.trim();
}

export const PROMO_OFFERS = [
  {
    id: 'welcome-100',
    badge: 'NEW PLAYER',
    title: '100% First Deposit Match',
    description: 'Double your first TapTapUp deposit up to $200.',
    code: 'STRIKE100',
  },
  {
    id: 'daily-20',
    badge: 'DAILY BOOST',
    title: '20% Every Reload Bonus',
    description: 'Get 20% extra play credit on daily deposits of $20 or more.',
    code: 'RELOAD20',
  },
  {
    id: 'refer-10',
    badge: 'REFERRAL',
    title: 'Referral percent',
    description: 'The inviter gets the admin referral percent once, when that player’s deposit succeeds.',
    code: 'FRIEND10',
  },
];

export interface ThreadMeta {
  id: ThreadId;
  name: string;
  role: string;
  preview: string;
  badge?: string;
  online: boolean;
}

export const SUPPORT_THREADS: ThreadMeta[] = [
  {
    id: 'concierge',
    name: 'GameStrike Concierge',
    role: '24/7 Support',
    preview: 'Deposits, cashouts, game IDs, and bonuses',
    badge: 'Main',
    online: true,
  },
];