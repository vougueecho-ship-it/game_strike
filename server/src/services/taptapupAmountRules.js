/**
 * TapTapUp Product Amount Conditions
 * @see https://taptapup.com/developers/docs/ (Reference → Product Amount Conditions)
 */

const CASHAPP_AMOUNTS = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 31, 40, 50, 60, 100, 125,
  130, 150, 200, 300, 400, 500,
];

const WALLET_PAY_AMOUNTS = [
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30, 31, 35, 40, 42, 50, 55, 60, 70,
  80, 100, 130, 150, 200,
];

const PAYPAL_AMOUNTS = WALLET_PAY_AMOUNTS.filter((n) => n <= 100);

const CREDIT_CARD_AMOUNTS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 25, 30, 31, 35, 40, 42, 50, 55, 60, 70, 80, 100];

const CHIME_AMOUNTS = [20, 25, 30, 31, 40, 50, 60, 100, 125, 130, 150, 200, 300, 400, 500];

const TIER_BY_SLUG = {
  cashapp: 'cashapp',
  applepay: 'wallet_pay',
  googlepay: 'wallet_pay',
  coinbase: 'wallet_pay',
  credit: 'credit_card',
  paypal: 'paypal',
  'chime-instant': 'chime',
  chimeinstant: 'chime',
  wallet: 'btc',
};

const RULES = {
  cashapp: {
    min: 2,
    max: 500,
    discrete: CASHAPP_AMOUNTS,
    chargeNote: 'Checkout may show $0.01 less (e.g. $20 → $19.99).',
  },
  wallet_pay: {
    min: 2,
    max: 200,
    discrete: WALLET_PAY_AMOUNTS,
    chargeNote: 'Requires Apple Pay or Google Pay at checkout. May show $0.01 less.',
  },
  credit_card: {
    min: 5,
    max: 100,
    discrete: CREDIT_CARD_AMOUNTS,
    chargeNote: 'May show $0.01 less at checkout.',
  },
  paypal: {
    min: 2,
    max: 100,
    discrete: PAYPAL_AMOUNTS,
    chargeNote: 'May show $0.01 less at checkout.',
  },
  chime: {
    min: 20,
    max: 500,
    discrete: CHIME_AMOUNTS,
    chargeNote: 'Chime charges the exact amount (no $0.01 adjustment).',
  },
  btc: {
    min: 5,
    max: 500,
    discrete: null,
    chargeNote: 'Any whole dollar from $5–$500.',
  },
};

export function tapTapUpAmountTier(gatewaySlug) {
  const key = String(gatewaySlug || '').toLowerCase();
  return TIER_BY_SLUG[key] || 'cashapp';
}

export function amountRuleMetaForSlug(gatewaySlug) {
  const tier = tapTapUpAmountTier(gatewaySlug);
  const rule = RULES[tier] || RULES.cashapp;
  return {
    tier,
    min: rule.min,
    max: rule.max,
    quickPick: (rule.discrete || []).filter((n) => [20, 25, 50, 100, 200].includes(n)),
    allowedCount: rule.discrete ? rule.discrete.length : 'range',
    chargeNote: rule.chargeNote,
  };
}

function nearestAllowed(allowed, whole) {
  let best = allowed[0];
  let bestDist = Math.abs(whole - best);
  for (const n of allowed) {
    const d = Math.abs(whole - n);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return best;
}

/**
 * @returns {{ ok: boolean, amount?: number, adjusted?: boolean, message?: string, allowed?: number[] }}
 */
export function normalizeTapTapUpAmount(gatewaySlug, amount, { snap = false } = {}) {
  const whole = Math.round(Number(amount));
  if (!whole || whole < 1) {
    return { ok: false, message: 'Enter a whole-dollar deposit amount.' };
  }

  const tier = tapTapUpAmountTier(gatewaySlug);
  const rule = RULES[tier] || RULES.cashapp;

  if (tier === 'btc') {
    if (whole < rule.min || whole > rule.max) {
      return {
        ok: false,
        message: `Bitcoin deposits must be $${rule.min}–$${rule.max} (whole dollars).`,
      };
    }
    return { ok: true, amount: whole };
  }

  const allowed = rule.discrete;
  if (allowed.includes(whole)) {
    return { ok: true, amount: whole };
  }

  const sample = allowed.filter((n) => n >= rule.min && n <= rule.max).slice(0, 12);
  const hint = sample.join(', ');

  if (snap) {
    const picked = nearestAllowed(allowed, whole);
    return {
      ok: true,
      amount: picked,
      adjusted: picked !== whole,
      message: picked !== whole ? `Adjusted to TapTapUp allowed amount $${picked} (you entered $${whole}).` : undefined,
    };
  }

  return {
    ok: false,
    allowed,
    message: `$${whole} is not allowed for this payment method. Use one of: ${hint}, … (see TapTapUp tier $${rule.min}–$${rule.max}).`,
  };
}