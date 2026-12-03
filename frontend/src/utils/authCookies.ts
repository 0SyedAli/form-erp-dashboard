/**
 * Utility for managing authentication cookies on the client side.
 * Ensures synchronization between client-side session state and
 * server-side Next.js Proxy/Middleware.
 */

export const AUTH_COOKIE_NAME = 'molty_auth_token';
export const SESSION_COOKIE_NAME = 'molty_session_id';
export const ROLE_COOKIE_NAME = 'molty_user_role';

const THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;

/**
 * Sets auth cookies across the frontend origin with strict SameSite=Lax.
 */
export function setAuthCookies(
  token: string,
  role: string,
  maxAgeSeconds: number = THIRTY_DAYS_SECONDS
): void {
  if (typeof document === 'undefined') return;

  const cookieOptions = `; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
  document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}${cookieOptions}`;
  document.cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}${cookieOptions}`;
  document.cookie = `${ROLE_COOKIE_NAME}=${encodeURIComponent(role)}${cookieOptions}`;
}

/**
 * Removes all authentication cookies and any accessible site cookies immediately.
 */
export function clearAuthCookies(): void {
  if (typeof document === 'undefined') return;

  const expireSuffix = '; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
  const cookieNames = new Set<string>([
    AUTH_COOKIE_NAME,
    SESSION_COOKIE_NAME,
    ROLE_COOKIE_NAME,
  ]);

  if (document.cookie) {
    for (const part of document.cookie.split(';')) {
      const eqIdx = part.indexOf('=');
      const rawName = (eqIdx >= 0 ? part.slice(0, eqIdx) : part).trim();
      if (rawName) cookieNames.add(rawName);
    }
  }

  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const paths = new Set<string>(['/', pathname]);
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  for (const name of cookieNames) {
    for (const path of paths) {
      document.cookie = `${name}=; path=${path}${expireSuffix}`;
      if (hostname && hostname !== 'localhost') {
        document.cookie = `${name}=; path=${path}; domain=${hostname}${expireSuffix}`;
        document.cookie = `${name}=; path=${path}; domain=.${hostname}${expireSuffix}`;
      }
    }
  }
}

/**
 * Safely parses cookie value by name on the client.
 */
export function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;

  const matches = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return matches ? decodeURIComponent(matches[1]) : null;
}
