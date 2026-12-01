'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { GLOBAL_NAVIGATION_SHORTCUTS, matchShortcut } from '@/lib/shortcuts';

/**
 * GlobalKeyboardShortcuts
 * Performance-optimized global keyboard listener mounted at RootLayout.
 * - Handles Alt+P, Alt+Shift+P, Alt+C, Alt+S with zero UI latency.
 * - Auto-prefetches routes to provide instant page transitions.
 * - Prevents duplicate navigations when already on destination route.
 */
export default function GlobalKeyboardShortcuts() {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);

  // Keep pathnameRef up to date without re-binding the event listener
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  // Idle route prefetching for sub-millisecond route transitions
  useEffect(() => {
    const prefetchRoutes = () => {
      GLOBAL_NAVIGATION_SHORTCUTS.forEach((shortcut) => {
        try {
          router.prefetch(shortcut.path);
        } catch {
          // Ignore prefetch failures
        }
      });
    };

    if (typeof window !== 'undefined') {
      if ('requestIdleCallback' in window) {
        const handle = (window as any).requestIdleCallback(prefetchRoutes, { timeout: 2000 });
        return () => (window as any).cancelIdleCallback?.(handle);
      } else {
        const timeout = setTimeout(prefetchRoutes, 500);
        return () => clearTimeout(timeout);
      }
    }
  }, [router]);

  // Keydown event listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Must be an Alt-driven key combination
      if (!e.altKey) return;

      const matched = matchShortcut(e, GLOBAL_NAVIGATION_SHORTCUTS);
      if (!matched) return;

      // Prevent default browser behavior (e.g. browser menu bar activations)
      e.preventDefault();
      e.stopPropagation();

      // Only push route if not already on it
      if (pathnameRef.current !== matched.path) {
        router.push(matched.path);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [router]);

  return null;
}
