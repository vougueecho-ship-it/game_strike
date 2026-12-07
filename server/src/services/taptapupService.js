import crypto from 'crypto';

const DEFAULT_BASE = 'https://taptapup.xyz/api/v1';

function apiBase() {
  return String(process.env.TAPTAPUP_API_BASE || DEFAULT_BASE).replace(/\/$/, '');
}

export function isTapTapUpSandbox() {
  if (String(process.env.TAPTAPUP_SANDBOX_MODE || '').toLowerCase() === 'true') return true;
  return apiBase().includes('taptapup.xyz');
}

/** Turn TapTapUp 422 amount errors into player-friendly text (docs: Product amount conditions). */
export function formatTapTapUpError(message, fallback = 'TapTapUp checkout failed.') {
  const text = String(message || '').trim();
  if (!text) return fallback;
  if (/not available.*Please choose/i.test(text)) {
    return `${text} Tip: use an exact allowed dollar amount for this payment method.`;
  }
  if (/product not found/i.test(text)) {
    return `${text} Check TAPTAPUP_PRODUCT_* IDs in server .env (sandbox IDs differ from live).`;
  }
  if (/not available for purchase/i.test(text)) {
    return `${text} This method may be live-only — disable it in sandbox or contact TapTapUp.`;
  }
  return text;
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

function envProduct(key, sandboxFallback, liveFallback = 0) {
  const raw = process.env[key];
  if (raw === '' || raw === '0') return 0;
  if (raw != null && String(raw).trim() !== '') return Number(raw);
  return isTapTapUpSandbox() ? sandboxFallback : liveFallback;
}

export const TAPTAPUP_PRODUCTS = {
  cashapp: envProduct('TAPTAPUP_PRODUCT_CASHAPP', 351867),
  card: envProduct('TAPTAPUP_PRODUCT_CARD', 351844),
  credit: (() => {
    const raw = process.env.TAPTAPUP_PRODUCT_CREDIT;
    if (raw === '' || raw === '0') return 0;
    if (raw != null && String(raw).trim() !== '') return Number(raw);
    if (isTapTapUpSandbox()) {
      const card = envProduct('TAPTAPUP_PRODUCT_CARD', 351844);
      return card || 351844;
    }
    return 0;
  })(),
  paypal: envProduct('TAPTAPUP_PRODUCT_PAYPAL', 378917),
  chime: envProduct('TAPTAPUP_PRODUCT_CHIME', 346720, 346728),
  btc: envProduct('TAPTAPUP_PRODUCT_BTC', 351854),
  default: (() => {
    const raw = process.env.TAPTAPUP_PRODUCT_DEFAULT;
    if (raw != null && String(raw).trim() !== '') return Number(raw);
    const cash = envProduct('TAPTAPUP_PRODUCT_CASHAPP', 351867, 0);
    return cash || (isTapTapUpSandbox() ? 351867 : 0);
  })(),
};

/** Per-gateway TapTapUp product (slug must match Mongo PaymentGateway.slug). */
export function tapTapUpConfigForGatewaySlug(slug) {
  const key = String(slug || '').toLowerCase();
  if (key === 'cashapp') {
    if (!TAPTAPUP_PRODUCTS.cashapp) return null;
    return { productId: TAPTAPUP_PRODUCTS.cashapp };
  }
  if (key === 'applepay') {
    if (!TAPTAPUP_PRODUCTS.card) return null;
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'applepay' };
  }
  if (key === 'googlepay') {
    if (!TAPTAPUP_PRODUCTS.card) return null;
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'googlepay' };
  }
  if (key === 'credit') {
    let productId = TAPTAPUP_PRODUCTS.credit;
    if (!productId) return null;
    if (isTapTapUpSandbox() && productId === 662202) {
      productId = TAPTAPUP_PRODUCTS.card;
    }
    return { productId };
  }
  if (key === 'paypal') {
    if (!TAPTAPUP_PRODUCTS.paypal) return null;
    return { productId: TAPTAPUP_PRODUCTS.paypal };
  }
  if (key === 'chime-instant' || key === 'chimeinstant') {
    let productId = TAPTAPUP_PRODUCTS.chime;
    if (!productId) return null;
    if (isTapTapUpSandbox() && productId === 346728) productId = 346720;
    return { productId };
  }
  if (key === 'wallet') {
    if (!TAPTAPUP_PRODUCTS.btc) return null;
    return { productId: TAPTAPUP_PRODUCTS.btc };
  }
  if (key.includes('coinbase')) {
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'applepay' };
  }
  return null;
}

/** Map gateway row or slug → TapTapUp product + optional wallet provider. */
export function resolveTapTapUpProduct(methodSlug, gatewayDoc) {
  const gwId = Number(gatewayDoc?.apiConfig?.taptapupProductId);
  if (gwId > 0) {
    const paymentProvider = gatewayDoc.apiConfig.taptapupPaymentProvider || undefined;
    return { productId: gwId, paymentProvider: paymentProvider || undefined };
  }

  const slug = String(gatewayDoc?.slug || methodSlug || '').toLowerCase();
  const exact = tapTapUpConfigForGatewaySlug(slug);
  if (exact) return exact;

  if (slug.includes('cashapp')) return { productId: TAPTAPUP_PRODUCTS.cashapp };
  if (slug.includes('googlepay')) {
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'googlepay' };
  }
  if (slug.includes('applepay') || slug.includes('apple')) {
    return { productId: TAPTAPUP_PRODUCTS.card, paymentProvider: 'applepay' };
  }
  if (slug.includes('credit') || slug.includes('debit')) {
    return tapTapUpConfigForGatewaySlug('credit') || { productId: TAPTAPUP_PRODUCTS.credit };
  }
  if (slug.includes('paypal')) return { productId: TAPTAPUP_PRODUCTS.paypal };
  if (slug.includes('chime-instant') || slug === 'chimeinstant') {
    return tapTapUpConfigForGatewaySlug('chime-instant');
  }
  if (slug.includes('wallet') || slug.includes('btc')) return { productId: TAPTAPUP_PRODUCTS.btc };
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
    const err = new Error(formatTapTapUpError(msg));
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