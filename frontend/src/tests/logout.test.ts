import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { store } from '@/store';
import { setAuthenticatedAccount } from '@/store/slices/authSlice';
import { setBranchFilter } from '@/store/slices/filterSlice';
import { setProductsBranchId, setProductsSearchQuery } from '@/store/slices/productsUiSlice';
import { openInvoiceDrawer } from '@/store/slices/invoiceDrawerSlice';
import { clearAllSiteData, clearSyncBrowserStorage, clearAsyncSiteData } from '@/utils/clearSiteData';
import { performLogout, resetAllClientReduxState } from '@/utils/performLogout';
import { clearAuthCookies, setAuthCookies } from '@/utils/authCookies';

describe('Logout & Complete Site Data Clearing', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clears localStorage, sessionStorage, and all document cookies synchronously', () => {
    const localClear = vi.fn();
    const sessionClear = vi.fn();
    const cookieWrites: string[] = [];

    let currentCookie = 'molty_session_id=abc; molty_auth_token=xyz; molty_user_role=SUPER_ADMIN; custom_pref=1';
    const mockDoc = {
      get cookie() {
        return currentCookie;
      },
      set cookie(val: string) {
        cookieWrites.push(val);
        if (val.includes('max-age=0')) {
          const name = val.split('=')[0];
          currentCookie = currentCookie
            .split('; ')
            .filter((c) => !c.startsWith(`${name}=`))
            .join('; ');
        } else {
          currentCookie = val;
        }
      },
    };

    vi.stubGlobal('document', mockDoc);
    vi.stubGlobal('window', {
      localStorage: { clear: localClear },
      sessionStorage: { clear: sessionClear },
      location: { pathname: '/products', hostname: 'localhost' },
    });

    clearSyncBrowserStorage();

    expect(localClear).toHaveBeenCalledTimes(1);
    expect(sessionClear).toHaveBeenCalledTimes(1);
    expect(cookieWrites.some((w) => w.startsWith('molty_session_id=;'))).toBe(true);
    expect(cookieWrites.some((w) => w.startsWith('molty_auth_token=;'))).toBe(true);
    expect(cookieWrites.some((w) => w.startsWith('molty_user_role=;'))).toBe(true);
    expect(cookieWrites.some((w) => w.startsWith('custom_pref=;'))).toBe(true);
    expect(currentCookie).toBe('');
  });

  it('deletes IndexedDB databases, Cache Storage entries, and unregisters Service Workers quickly', async () => {
    const deletedDbs: string[] = [];
    const deletedCaches: string[] = [];
    const unregisterMock = vi.fn().mockResolvedValue(true);

    const mockIndexedDB = {
      databases: vi.fn().mockResolvedValue([
        { name: 'foam_shop_pos_offline_db' },
        { name: 'extra_db' },
      ]),
      deleteDatabase: vi.fn((name: string) => {
        deletedDbs.push(name);
        const req: { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {};
        queueMicrotask(() => req.onsuccess?.());
        return req;
      }),
    };

    const mockCaches = {
      keys: vi.fn().mockResolvedValue(['foam-shop-pos-v2', 'runtime-cache']),
      delete: vi.fn(async (key: string) => {
        deletedCaches.push(key);
        return true;
      }),
    };

    vi.stubGlobal('window', {
      indexedDB: mockIndexedDB,
      caches: mockCaches,
      localStorage: { clear: vi.fn() },
      sessionStorage: { clear: vi.fn() },
      location: { pathname: '/', hostname: 'localhost' },
    });
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([{ unregister: unregisterMock }]),
      },
    });

    await clearAsyncSiteData(150);

    expect(deletedDbs).toContain('foam_shop_pos_offline_db');
    expect(deletedDbs).toContain('extra_db');
    expect(deletedCaches).toEqual(['foam-shop-pos-v2', 'runtime-cache']);
    expect(unregisterMock).toHaveBeenCalledTimes(1);
  });

  it('never hangs if IndexedDB deleteDatabase is blocked', async () => {
    const blockedIdb = {
      deleteDatabase: vi.fn(() => ({})), // never resolves callbacks
    };
    vi.stubGlobal('window', {
      indexedDB: blockedIdb,
      localStorage: { clear: vi.fn() },
      sessionStorage: { clear: vi.fn() },
      location: { pathname: '/', hostname: 'localhost' },
    });
    vi.stubGlobal('navigator', {});

    const start = Date.now();
    await clearAllSiteData(50);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(250);
  });

  it('resets all Redux slices and executes non-blocking logout with keepalive + redirect', async () => {
    store.dispatch(
      setAuthenticatedAccount({
        id: 'ACC-1',
        loginId: 'admin',
        name: 'Admin',
        role: 'SUPER_ADMIN',
        permissions: {},
        isActive: true,
      })
    );
    store.dispatch(setBranchFilter('BR-1'));
    store.dispatch(setProductsBranchId('BR-1'));
    store.dispatch(setProductsSearchQuery('ortho'));
    store.dispatch(openInvoiceDrawer('INV-1'));

    const replaceMock = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('document', { cookie: '' });
    vi.stubGlobal('window', {
      localStorage: { clear: vi.fn() },
      sessionStorage: { clear: vi.fn() },
      location: { pathname: '/products', hostname: 'localhost', replace: replaceMock },
    });
    vi.stubGlobal('navigator', {});

    await performLogout(store.dispatch);

    const state = store.getState();
    expect(state.auth.isAuthenticated).toBe(false);
    expect(state.auth.currentUser).toBeNull();
    expect(state.filters.branchId).toBe('all');
    expect(state.productsUi.searchQuery).toBe('');
    expect(state.invoiceDrawer.isOpen).toBe(false);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ method: 'POST', credentials: 'include', keepalive: true })
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST', credentials: 'include', keepalive: true })
    );
    expect(replaceMock).toHaveBeenCalledWith('/login');
  });

  it('resetAllClientReduxState clears slices cleanly without browser globals', () => {
    store.dispatch(setProductsSearchQuery('foam'));
    resetAllClientReduxState(store.dispatch);
    expect(store.getState().productsUi.searchQuery).toBe('');
    expect(store.getState().auth.isAuthenticated).toBe(false);
  });

  it('setAuthCookies and clearAuthCookies work cleanly together', () => {
    let cookieJar = '';
    const writes: string[] = [];
    vi.stubGlobal('document', {
      get cookie() {
        return cookieJar;
      },
      set cookie(val: string) {
        writes.push(val);
        cookieJar = val;
      },
    });
    vi.stubGlobal('window', { location: { pathname: '/', hostname: 'localhost' } });

    setAuthCookies('tok-123', 'SUPER_ADMIN');
    expect(writes.length).toBe(3);
    clearAuthCookies();
    expect(writes.some((w) => w.includes('max-age=0'))).toBe(true);
  });
});
