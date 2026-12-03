'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { WifiOff } from 'lucide-react';
import { useAppSelector } from '@/store';
import { useIsHydrated, useOnlineStatus } from '@/lib/offline/posOfflineSync';
import {
  OFFLINE_REDIRECT_SECONDS,
  OFFLINE_TARGET_ROUTE,
  computeRemainingCountdownSeconds,
  shouldTriggerOfflineRedirect,
} from '@/lib/offline/offlineRedirect';

const RING_RADIUS = 114;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Global Offline Countdown Overlay:
 * When internet disconnects anywhere outside /pos, blurs the screen behind a sleek
 * circular film-reel / radar 5-second countdown dial ("No Internet").
 * Cancels immediately if connectivity returns; otherwise redirects reliably to /pos.
 */
export default function OfflineRedirectOverlay() {
  const pathname = usePathname();
  const router = useRouter();
  const isHydrated = useIsHydrated();
  const isOnline = useOnlineStatus();
  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated);

  const isActive =
    isHydrated &&
    shouldTriggerOfflineRedirect({
      pathname,
      isOnline,
      isAuthenticated,
    });

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const redirectedRef = useRef<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(OFFLINE_REDIRECT_SECONDS);

  // Warm /pos route & Service Worker page shell while online + authenticated
  // so offline redirect works instantaneously even if the user hasn't opened /pos yet.
  useEffect(() => {
    if (!isHydrated || !isOnline || !isAuthenticated) return;

    const warmPosOfflineTarget = () => {
      try {
        router.prefetch(OFFLINE_TARGET_ROUTE);
      } catch {
        // Ignore prefetch failures
      }
      if (
        typeof navigator !== 'undefined' &&
        'serviceWorker' in navigator &&
        navigator.serviceWorker.controller
      ) {
        navigator.serviceWorker.controller.postMessage({ type: 'CACHE_POS_SHELL' });
      }
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const idleWin = window as Window & {
        requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback: (id: number) => void;
      };
      const id = idleWin.requestIdleCallback(warmPosOfflineTarget, { timeout: 2500 });
      return () => idleWin.cancelIdleCallback(id);
    }

    const timer = setTimeout(warmPosOfflineTarget, 600);
    return () => clearTimeout(timer);
  }, [isHydrated, isOnline, isAuthenticated, router]);

  // Synchronize native top-layer <dialog> & run 5-second countdown only while disconnected
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isActive) {
      redirectedRef.current = false;
      if (dialog?.open) {
        dialog.close();
      }
      return;
    }

    redirectedRef.current = false;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        // Ignore if already open or detached in test environment
      }
    }

    const startedAt = Date.now();
    let fallbackNavTimer: ReturnType<typeof setTimeout> | null = null;

    // Schedule initial 5s display cleanly outside synchronous effect body
    const initTimer = setTimeout(() => {
      setSecondsLeft(OFFLINE_REDIRECT_SECONDS);
    }, 0);

    const interval = setInterval(() => {
      // Abort redirect immediately if connectivity returned
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        clearInterval(interval);
        return;
      }

      const remaining = computeRemainingCountdownSeconds(
        startedAt,
        Date.now(),
        OFFLINE_REDIRECT_SECONDS
      );
      setSecondsLeft(remaining);

      if (remaining <= 0 && !redirectedRef.current) {
        redirectedRef.current = true;
        clearInterval(interval);
        if (dialog?.open) {
          dialog.close();
        }
        try {
          router.replace(OFFLINE_TARGET_ROUTE);
        } catch {
          // Fallback handled below
        }
        // If Next.js RSC fetch cannot complete offline (not yet in router cache),
        // trigger full navigation so Service Worker serves cached /pos shell immediately
        // without triggering any page-level beforeunload confirmation prompt.
        fallbackNavTimer = setTimeout(() => {
          if (
            typeof window !== 'undefined' &&
            window.location.pathname !== OFFLINE_TARGET_ROUTE &&
            !navigator.onLine
          ) {
            const bypassUnloadPrompt = (ev: BeforeUnloadEvent) => {
              ev.stopImmediatePropagation();
            };
            window.onbeforeunload = null;
            window.addEventListener('beforeunload', bypassUnloadPrompt, { capture: true });
            window.location.replace(OFFLINE_TARGET_ROUTE);
          }
        }, 420);
      }
    }, 200);

    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
      if (fallbackNavTimer) clearTimeout(fallbackNavTimer);
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, [isActive, router]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="offline-countdown-title"
      aria-live="assertive"
      onCancel={(e) => {
        // Non-dismissible while offline — resolves automatically when online or at 0s
        e.preventDefault();
      }}
      className="offline-countdown-dialog"
    >
      {isActive && (
        <div className="flex flex-col items-center justify-center select-none p-4">
          {/* Circular Film-Reel / Radar Countdown Dial */}
          <div className="relative w-64 h-64 sm:w-72 sm:h-72 rounded-full flex items-center justify-center shadow-[0_25px_70px_rgba(2,6,23,0.75)]">
            {/* Subtle glowing outer halo */}
            <div className="absolute -inset-2 rounded-full bg-gradient-to-tr from-rose-500/25 via-amber-400/15 to-emerald-400/25 blur-lg pointer-events-none" />

            {/* Dial metallic / frosted dark face */}
            <div className="relative w-full h-full rounded-full overflow-hidden bg-[radial-gradient(circle_at_35%_30%,#334155_0%,#0f172a_68%,#020617_100%)] border border-white/25 flex items-center justify-center">
              {/* Rotating 1-second cinema radar sweep wedge */}
              <div className="offline-radar-sweep absolute inset-0 rounded-full pointer-events-none" />

              {/* Horizontal & vertical crosshairs */}
              <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/15 pointer-events-none" />
              <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/15 pointer-events-none" />

              {/* Concentric hairline inner ring */}
              <div className="absolute inset-5 rounded-full border border-white/20 pointer-events-none" />

              {/* Smooth 5-second SVG countdown progress arc */}
              <svg
                viewBox="0 0 260 260"
                className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                aria-hidden="true"
              >
                <circle
                  cx="130"
                  cy="130"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="4"
                />
                <circle
                  cx="130"
                  cy="130"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  className="offline-ring-drain"
                  style={
                    {
                      '--ring-circumference': `${RING_CIRCUMFERENCE}`,
                    } as React.CSSProperties
                  }
                />
              </svg>

              {/* Center Status + Bold Countdown Number */}
              <div className="relative z-10 flex flex-col items-center justify-center text-center px-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-bold uppercase tracking-widest mb-1">
                  <WifiOff className="w-3 h-3" />
                  <span id="offline-countdown-title">No Internet</span>
                </div>

                <div
                  key={secondsLeft}
                  className="text-7xl sm:text-8xl font-black text-white leading-none tracking-tight tabular-nums drop-shadow-[0_4px_16px_rgba(0,0,0,0.65)] animate-in zoom-in-90 duration-150"
                >
                  {Math.max(0, secondsLeft)}
                </div>

                <p className="mt-2 text-[11px] font-semibold text-slate-200/90 tracking-wide">
                  Switching to Offline POS
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
