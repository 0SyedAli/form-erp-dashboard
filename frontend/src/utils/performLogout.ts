import type { AppDispatch } from '@/store';
import { logout } from '@/store/slices/authSlice';
import { resetFilters } from '@/store/slices/filterSlice';
import { closeInvoiceDrawer } from '@/store/slices/invoiceDrawerSlice';
import { resetProductsFilters, setProductsPendingToast } from '@/store/slices/productsUiSlice';
import { erpApi } from '@/store/services/apiSlice';
import { authApi } from '@/store/services/authApi';
import { catalogueApi } from '@/store/services/catalogueApi';
import { inventoryApi } from '@/store/services/inventoryApi';
import { posApi } from '@/store/services/posApi';
import { purchasesApi } from '@/store/services/purchasesApi';
import { reportsApi } from '@/store/services/reportsApi';
import { clearAllSiteData } from './clearSiteData';

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001/api/v1';

/**
 * Resets all Redux slices and all 7 RTK Query API caches immediately.
 */
export function resetAllClientReduxState(dispatch: AppDispatch): void {
  dispatch(logout());
  dispatch(resetFilters());
  dispatch(resetProductsFilters());
  dispatch(setProductsPendingToast(null));
  dispatch(closeInvoiceDrawer());

  dispatch(erpApi.util.resetApiState());
  dispatch(authApi.util.resetApiState());
  dispatch(catalogueApi.util.resetApiState());
  dispatch(inventoryApi.util.resetApiState());
  dispatch(posApi.util.resetApiState());
  dispatch(purchasesApi.util.resetApiState());
  dispatch(reportsApi.util.resetApiState());
}

/**
 * Fast, non-blocking logout that:
 * 1. Sends backend session invalidation with `keepalive: true` (does not block redirect)
 * 2. Clears frontend-origin HttpOnly/session cookies via `/api/auth/logout`
 * 3. Resets all Redux & RTK Query in-memory state
 * 4. Clears all browser site data (localStorage, sessionStorage, cookies, IndexedDB, Cache Storage, SW)
 * 5. Performs a hard navigation to `/login` so no stale JS memory survives
 */
export async function performLogout(dispatch: AppDispatch): Promise<void> {
  // 1. Fire backend session invalidation without blocking the UI
  if (typeof fetch !== 'undefined') {
    try {
      void fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        keepalive: true,
      }).catch(() => {});
    } catch {}
  }

  // 2. Clear Redux/RTK state & synchronous storage immediately
  resetAllClientReduxState(dispatch);

  // 3. In parallel: clear frontend HttpOnly cookies (<5ms) + clear IndexedDB/Caches/SW (capped at 180ms)
  const frontendCookieClearPromise =
    typeof fetch !== 'undefined'
      ? fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
          keepalive: true,
        }).catch(() => {})
      : Promise.resolve();

  await Promise.race([
    Promise.allSettled([frontendCookieClearPromise, clearAllSiteData(180)]),
    new Promise<void>((resolve) => setTimeout(resolve, 220)),
  ]);

  // 4. Hard redirect to /login so memory, caches, and middleware state are completely clean
  if (typeof window !== 'undefined') {
    window.location.replace('/login');
  }
}
