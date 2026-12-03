export const OFFLINE_REDIRECT_SECONDS = 5;
export const OFFLINE_TARGET_ROUTE = '/pos';

export interface OfflineRedirectCheckInput {
  pathname: string | null | undefined;
  isOnline: boolean;
  isAuthenticated: boolean;
}

/**
 * Determines whether the global 5-second offline redirect countdown should activate.
 * Only /pos is offline-capable; unauthenticated users on /login or /unauthorized
 * must not be redirected to an empty/protected /pos route.
 */
export function shouldTriggerOfflineRedirect({
  pathname,
  isOnline,
  isAuthenticated,
}: OfflineRedirectCheckInput): boolean {
  if (isOnline) return false;
  if (!isAuthenticated) return false;

  const cleanPath = (pathname || '/').split('?')[0];
  if (cleanPath === OFFLINE_TARGET_ROUTE) return false;
  if (cleanPath === '/login' || cleanPath === '/unauthorized') return false;

  return true;
}

/**
 * Computes remaining whole countdown seconds (5..0) from an elapsed duration.
 */
export function computeRemainingCountdownSeconds(
  startedAtMs: number,
  nowMs: number,
  durationSeconds: number = OFFLINE_REDIRECT_SECONDS
): number {
  const elapsedMs = Math.max(0, nowMs - startedAtMs);
  const remainingMs = Math.max(0, durationSeconds * 1000 - elapsedMs);
  return Math.ceil(remainingMs / 1000);
}
