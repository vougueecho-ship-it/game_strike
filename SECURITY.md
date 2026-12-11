# GameStrike.io — Production Security

## Deploy order

1. Set `server/.env` on the VPS (never commit). Required: strong `JWT_SECRET` (32+ random chars), `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CLIENT_ORIGIN`, `PUBLIC_APP_URL`, TapTapUp live keys, game API secrets, SMTP, `GOOGLE_*`, `GEMINI_*`.
2. Optional: `ADMIN_UI_SLUG` (server) and `VITE_ADMIN_UI_SLUG` (same value at `npm run build`) to hide the admin hash route from `#/admin`.
3. `npm ci && npm run build` (set `VITE_ADMIN_UI_SLUG` in the environment if used).
4. `cd server && npm ci && NODE_ENV=production pm2 restart gamestrike-api --update-env`.
5. TapTapUp webhook: `https://gamestrike.io/api/webhooks/taptapup`.
6. Use Cloudflare or nginx rate limits on `/api/auth/*` in addition to app limits.

## Session / token epoch

- JWTs include `tokenVersion` (`tv`). Password reset bumps `tokenVersion`; old tokens return **401**.
- After deploying auth changes or resetting an admin password, **all staff must sign in again**.

## Admin panel (canonical URL)

**Slug (use everywhere):** `gs-secure-desk-7f3a`

| Where | Value |
|--------|--------|
| Browser | `https://gamestrike.io/#/gs-secure-desk-7f3a` |
| `server/.env` | `ADMIN_UI_SLUG=gs-secure-desk-7f3a` |
| Build | `VITE_ADMIN_UI_SLUG=gs-secure-desk-7f3a npm run build` |
| Admin APK | `admin-app/capacitor.config.ts` → same hash |

- `#/admin` does **not** work in production builds (dev only).
- Admin API: `Authorization: Bearer <token>` from `/api/auth/login` (role `admin`).
- Masked secrets in `GET /api/admin/overview`; add `?reveal=secrets` when editing game/mailbox credentials.

## Secrets

- Keep all API keys, Mongo URI, TapTapUp shared/webhook secrets, and game provider keys in `server/.env` only.
- Do not expose `devOtp` in production (`NODE_ENV=production`).