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

/** Browser hash + path (Capacitor admin APK) both open AdminSuite. */
export function isAdminRouteLocation(): boolean {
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

export function parseAppRoute(): RouteView {
  const hash = window.location.hash || '';
  if (hash === '#/games') return 'games';
  if (isAdminRouteLocation()) return 'admin';
  return 'chat';
}