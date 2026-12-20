import type { RouteView } from './types';

export function adminUiSlug(): string {
  const raw =
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_ADMIN_UI_SLUG ||
    'gs-secure-desk-7f3a';
  const slug = String(raw).replace(/[^a-z0-9-]/gi, '');
  return slug || 'gs-secure-desk-7f3a';
}

export function adminPanelHash(): string {
  return `#/${adminUiSlug()}`;
}

export function adminPanelPath(): string {
  return `/${adminUiSlug()}`;
}

const ADMIN_NATIVE_FLAG = 'gs_admin';

/** GameStrike Admin APK (io.gamestrike.admin) — set in index bootstrap + Capacitor. */
export function isAdminNativeShell(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (sessionStorage.getItem('gs_native_admin') === '1') return true;
  } catch {
    /* private mode */
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get(ADMIN_NATIVE_FLAG) === '1') return true;
  return false;
}

/** Browser hash + path (Capacitor admin APK) both open AdminSuite. */
export function isAdminRouteLocation(): boolean {
  if (isAdminNativeShell()) return true;
  const slug = adminUiSlug();
  const hash = window.location.hash || '';
  const path = (window.location.pathname || '/').replace(/\/$/, '') || '/';
  if (hash === `#/${slug}` || hash.startsWith(`#/${slug}?`) || hash.startsWith(`#/${slug}/`)) {
    return true;
  }
  if (path === `/${slug}`) return true;
  const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && (hash === '#/admin' || path === '/admin')) return true;
  return false;
}

export function adminLiveUrl(): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
      ? window.location.origin
      : 'https://gamestrike.io';
  return `${origin}/?${ADMIN_NATIVE_FLAG}=1${adminPanelHash()}`;
}

export function parseAppRoute(): RouteView {
  const hash = window.location.hash || '';
  if (hash === '#/games') return 'games';
  if (isAdminRouteLocation()) return 'admin';
  return 'chat';
}