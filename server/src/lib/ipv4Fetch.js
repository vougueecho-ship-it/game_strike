import http from 'http';
import https from 'https';

/**
 * Forces IPv4 (family: 4) + HTTP/1.1 for upstream game provider APIs.
 * Prevents Hostinger/Ubuntu VPS from routing via IPv6 (which fails IPv4 whitelists like 2.25.218.82)
 * and prevents HTTP/2 stream resets on strict PHP/Nginx/BaoTa proxies.
 */
export async function ipv4Fetch(url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body = undefined,
    timeoutMs = 15000,
    signal = undefined,
  } = options;

  const parsed = new URL(url);
  const transport = parsed.protocol === 'http:' ? http : https;

  const outHeaders = { ...headers };
  let payloadBuf = null;

  if (body !== undefined && body !== null) {
    if (Buffer.isBuffer(body)) {
      payloadBuf = body;
    } else if (typeof body === 'string') {
      payloadBuf = Buffer.from(body, 'utf8');
    } else if (body instanceof URLSearchParams) {
      payloadBuf = Buffer.from(body.toString(), 'utf8');
      if (!outHeaders['Content-Type'] && !outHeaders['content-type']) {
        outHeaders['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const req = new Request('http://localhost', { method: 'POST', body });
      const ct = req.headers.get('content-type');
      if (ct) outHeaders['Content-Type'] = ct;
      payloadBuf = Buffer.from(await req.arrayBuffer());
    } else {
      payloadBuf = Buffer.from(String(body), 'utf8');
    }
    if (!outHeaders['Content-Length'] && !outHeaders['content-length']) {
      outHeaders['Content-Length'] = String(payloadBuf.length);
    }
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const req = transport.request(
      parsed,
      {
        method,
        family: 4,
        headers: outHeaders,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          if (settled) return;
          settled = true;
          const rawBuf = Buffer.concat(chunks);
          const status = Number(res.statusCode || 0);
          resolve({
            ok: status >= 200 && status < 300,
            status,
            headers: res.headers,
            async text() {
              return rawBuf.toString('utf8');
            },
            async json() {
              return JSON.parse(rawBuf.toString('utf8'));
            },
          });
        });
      }
    );

    const onAbort = () => {
      if (settled) return;
      settled = true;
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      req.destroy(err);
      reject(err);
    };

    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }

    req.on('timeout', () => {
      if (settled) return;
      settled = true;
      const err = new Error('Connection timed out');
      err.code = 'ETIMEDOUT';
      req.destroy(err);
      reject(err);
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });

    if (payloadBuf) req.write(payloadBuf);
    req.end();
  });
}
