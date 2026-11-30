import crypto from 'crypto';

const DEFAULT_BASE = 'https://taptapup.xyz/api/v1';

function apiBase() {
  return String(process.env.TAPTAPUP_API_BASE || DEFAULT_BASE).replace(/\/$/, '');
}

function merchantId() {
  const id = process.env.TAPTAPUP_MERCHANT_ID || '';
  if (!id) throw new Error('TapTapUp merchant ID (TAPTAPUP_MERCHANT_ID) is not configured.');
  return id;
}

function sharedSecret() {
  const secret = process.env.TAPTAPUP_SHARED_SECRET || '';
  if (!secret) throw new Error('TapTapUp shared secret (TAPTAPUP_SHARED_SECRET) is not configured.');
  return secret;
}

function webhookSecret() {
  return process.env.TAPTAPUP_WEBHOOK_SECRET || '';
}

export const TAPTAPUP_PRODUCTS = {
  cashapp: Number(process.env.TAPTAPUP_PRODUCT_CASHAPP || 351867),
  card: Number(process.env.TAPTAPUP_PRODUCT_CARD || 351844),
  credit: Number(process.env.TAPTAPUP_PRODUCT_CREDIT || 662202),
  paypal: Number(process.env.TAPTAPUP_PRODUCT_PAYPAL || 378917),
  chime: Number(process.env.TAPTAPUP_PRODUCT_CHIME || 346728),
  btc: Number(process.env.TAPTAPUP_PRODUCT_BTC || 351854),
  default: Number(process.env.TAPTAPUP_PRODUCT_DEFAULT || process.env.TAPTAPUP_PRODUCT_CASHAPP || 351867),
};

/** Map GameStrike gateway slug → TapTapUp product + optional wallet provider. */
export function resolveTapTapUpProduct(methodSlug) {
  const slug = String(methodSlug || '').toLowerCase();
  if (slug.includes('cashapp') || slug === 'cashapp') {
    return { productId: TAPTAPUP_PRODUCTS.cashapp };
  }
  if (slug === 'googlepay' || slug.includes('googlepay')) {
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'googlepay' };
  }
  if (slug === 'applepay' || slug.includes('applepay') || slug.includes('apple')) {
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'applepay' };
  }
  if (slug === 'credit' || slug.includes('debit') || slug.includes('creditcard')) {
    return { productId: TAPTAPUP_PRODUCTS.credit };
  }
  if (slug.includes('coinbase')) {
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'applepay' };
  }
  if (slug.includes('wallet') || slug.includes('btc') || slug.includes('crypto') || slug === 'wallet') {
    return { productId: TAPTAPUP_PRODUCTS.btc };
  }
  if (slug.includes('paypal')) {
    return { productId: TAPTAPUP_PRODUCTS.paypal };
  }
  if (slug === 'chime-instant' || slug === 'chimeinstant' || slug.includes('chime-instant')) {
    return { productId: TAPTAPUP_PRODUCTS.chime };
  }
  return { productId: TAPTAPUP_PRODUCTS.default };
}

function signBody(bodyString) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = crypto.createHmac('sha256', sharedSecret()).update(timestamp + bodyString).digest('hex');
  return { timestamp, signature };
}

async function signedPost(path, payload) {
  const bodyString = JSON.stringify(payload);
  const { timestamp, signature } = signBody(bodyString);
  const res = await fetch(`${apiBase()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Merchant-ID': merchantId(),
      'X-Timestamp': timestamp,
      'X-Signature': signature,
    },
    body: bodyString,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.data?.message || data?.message || `TapTapUp API error (${res.status})`;
    const err = new Error(msg);
    err.code = data?.data?.error || 'taptapup_error';
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * POST /api/v1/initiate-payment
 */
export async function initiateTapTapUpPayment({
  productId,
  amount,
  email,
  merchantReference,
  returnUrl,
  webhookUrl,
  paymentProvider,
}) {
  const wholeAmount = Math.round(Number(amount));
  if (!wholeAmount || wholeAmount < 1) {
    throw new Error('Amount must be a whole USD number of at least $1.');
  }
  if (!email || !String(email).includes('@')) {
    throw new Error('A valid customer email is required for TapTapUp checkout.');
  }

  const payload = {
    product_id: Number(productId),
    amount: wholeAmount,
    email: String(email).trim(),
    merchant_reference: String(merchantReference),
    return_url: returnUrl,
    webhook_url: webhookUrl,
  };
  if (paymentProvider) {
    payload.payment_provider = paymentProvider;
  }

  const data = await signedPost('/initiate-payment', payload);
  const row = data?.data || {};
  return {
    id: row.token,
    token: row.token,
    url: row.redirect_url,
    redirectUrl: row.redirect_url,
    expiresIn: row.expires_in,
    requestedAmount: row.requested_amount,
    finalAmount: row.final_amount,
    raw: data,
  };
}

export async function verifyTapTapUpToken(token) {
  const res = await fetch(`${apiBase()}/verify-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: String(token) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.data?.message || `TapTapUp verify-token failed (${res.status})`);
  }
  return data?.data || {};
}

export async function getTapTapUpStatus(token) {
  const res = await fetch(`${apiBase()}/status/${encodeURIComponent(token)}`, { method: 'GET' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.data?.message || `TapTapUp status failed (${res.status})`);
  }
  return data?.data || {};
}

/**
 * Webhook: HMAC-SHA256 hex of timestamp + raw body, keyed by webhook_secret.
 */
export function verifyTapTapUpWebhook(rawBody, headers, toleranceSec = 300) {
  const secret = webhookSecret();
  if (!secret) return false;
  const timestamp = headers['x-timestamp'] || headers['X-Timestamp'] || '';
  const received = headers['x-signature'] || headers['X-Signature'] || '';
  if (!timestamp || !received) return false;
  if (toleranceSec > 0 && Math.abs(Date.now() / 1000 - Number(timestamp)) > toleranceSec) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', secret)
    .update(String(timestamp) + rawBody.toString('utf8'))
    .digest('hex');
  if (!/^[0-9a-f]{64}$/i.test(String(received))) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(received, 'hex'));
}