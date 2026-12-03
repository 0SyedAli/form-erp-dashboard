import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  OFFLINE_REDIRECT_SECONDS,
  OFFLINE_TARGET_ROUTE,
  shouldTriggerOfflineRedirect,
  computeRemainingCountdownSeconds,
} from '@/lib/offline/offlineRedirect';

describe('Global 5-Second Offline Countdown & Redirect to /pos', () => {
  it('stays inactive whenever internet is online or user is unauthenticated', () => {
    expect(
      shouldTriggerOfflineRedirect({
        pathname: '/admin/dashboard',
        isOnline: true,
        isAuthenticated: true,
      })
    ).toBe(false);

    expect(
      shouldTriggerOfflineRedirect({
        pathname: '/admin/dashboard',
        isOnline: false,
        isAuthenticated: false,
      })
    ).toBe(false);
  });

  it('does not trigger on /pos (already offline-capable) or auth gate pages', () => {
    expect(
      shouldTriggerOfflineRedirect({
        pathname: '/pos',
        isOnline: false,
        isAuthenticated: true,
      })
    ).toBe(false);

    expect(
      shouldTriggerOfflineRedirect({
        pathname: '/pos?editInvoiceId=inv-123',
        isOnline: false,
        isAuthenticated: true,
      })
    ).toBe(false);

    expect(
      shouldTriggerOfflineRedirect({
        pathname: '/login',
        isOnline: false,
        isAuthenticated: true,
      })
    ).toBe(false);

    expect(
      shouldTriggerOfflineRedirect({
        pathname: '/unauthorized',
        isOnline: false,
        isAuthenticated: true,
      })
    ).toBe(false);
  });

  it('activates countdown on non-POS authenticated routes when connection drops', () => {
    const routes = [
      '/admin/dashboard',
      '/branch/dashboard',
      '/products',
      '/inventory',
      '/customers',
      '/purchases',
      '/pos/history',
    ];

    for (const route of routes) {
      expect(
        shouldTriggerOfflineRedirect({
          pathname: route,
          isOnline: false,
          isAuthenticated: true,
        })
      ).toBe(true);
    }
  });

  it('counts down cleanly from 5s to 0s and never goes negative', () => {
    expect(OFFLINE_REDIRECT_SECONDS).toBe(5);
    expect(OFFLINE_TARGET_ROUTE).toBe('/pos');

    const start = 100_000;
    expect(computeRemainingCountdownSeconds(start, start)).toBe(5);
    expect(computeRemainingCountdownSeconds(start, start + 250)).toBe(5);
    expect(computeRemainingCountdownSeconds(start, start + 1_100)).toBe(4);
    expect(computeRemainingCountdownSeconds(start, start + 2_200)).toBe(3);
    expect(computeRemainingCountdownSeconds(start, start + 3_500)).toBe(2);
    expect(computeRemainingCountdownSeconds(start, start + 4_100)).toBe(1);
    expect(computeRemainingCountdownSeconds(start, start + 5_000)).toBe(0);
    expect(computeRemainingCountdownSeconds(start, start + 9_000)).toBe(0);
  });

  it('mounts OfflineRedirectOverlay globally with accessible native modal blur & scroll-lock CSS', () => {
    const layoutSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/layout.tsx'),
      'utf8'
    );
    const cssSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/globals.css'),
      'utf8'
    );
    const overlaySource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/common/OfflineRedirectOverlay.tsx'),
      'utf8'
    );

    expect(layoutSource).toContain('<OfflineRedirectOverlay />');
    expect(overlaySource).toContain('<dialog');
    expect(overlaySource).toContain('dialog.showModal()');
    expect(overlaySource).toContain('No Internet');
    expect(overlaySource).toContain('router.replace(OFFLINE_TARGET_ROUTE)');
    expect(overlaySource).toContain('stopImmediatePropagation');
    expect(overlaySource).toContain('window.location.replace(OFFLINE_TARGET_ROUTE)');

    const historySource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/pos/history/SalesHistoryClient.tsx'),
      'utf8'
    );
    expect(historySource).not.toContain('handleBeforeUnload');

    expect(cssSource).toContain('dialog.offline-countdown-dialog:modal');
    expect(cssSource).toContain('dialog.offline-countdown-dialog::backdrop');
    expect(cssSource).toContain('backdrop-filter: blur(');
    expect(cssSource).toContain('overscroll-behavior: contain');
    expect(cssSource).toContain('offline-radar-sweep');
  });
});
