'use client';

import React from 'react';

export default function POSLoadingSkeleton() {
  return (
    <div className="flex flex-col h-screen w-full bg-[#f4f6fa] overflow-hidden font-sans select-none">
      {/* Header Skeleton */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 animate-pulse" />
          <div className="space-y-1.5">
            <div className="h-4 w-32 bg-slate-200 rounded animate-pulse" />
            <div className="h-3 w-24 bg-slate-100 rounded animate-pulse" />
          </div>
        </div>
        <div className="h-10 flex-1 max-w-md bg-slate-100 rounded-xl animate-pulse hidden md:block" />
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 bg-slate-100 rounded-xl animate-pulse" />
          <div className="h-9 w-24 bg-slate-100 rounded-xl animate-pulse" />
        </div>
      </div>

      {/* Main Workspace Skeleton */}
      <div className="flex-1 flex overflow-hidden p-3 gap-3 min-h-0">
        <div className="flex-1 flex flex-col gap-3 min-w-0 min-h-0">
          {/* Brand Strip */}
          <div className="flex items-center gap-3 overflow-hidden shrink-0">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="min-w-[145px] h-[74px] rounded-2xl bg-white border border-slate-200/80 animate-pulse shrink-0"
              />
            ))}
          </div>

          {/* Categories + Products */}
          <div className="flex-1 flex gap-3 min-h-0">
            <div className="hidden lg:flex w-48 bg-white rounded-2xl border border-slate-200/80 p-3 flex-col gap-2 shrink-0">
              {Array.from({ length: 7 }).map((_, idx) => (
                <div key={idx} className="h-9 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>

            <div className="flex-1 bg-white rounded-2xl border border-slate-200/80 p-4 overflow-hidden">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
                <div className="h-5 w-40 bg-slate-200 rounded animate-pulse" />
                <div className="h-8 w-56 bg-slate-100 rounded-xl animate-pulse" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-slate-200/80 p-3.5 space-y-3 bg-white"
                  >
                    <div className="w-full h-24 rounded-xl bg-slate-100 animate-pulse" />
                    <div className="h-3.5 w-20 bg-slate-100 rounded animate-pulse" />
                    <div className="h-4 w-3/4 bg-slate-200 rounded animate-pulse" />
                    <div className="h-4 w-24 bg-slate-100 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Cart Skeleton */}
        <div className="hidden lg:flex w-[400px] xl:w-[440px] shrink-0 bg-white rounded-2xl border border-slate-200/80 p-4 flex-col justify-between">
          <div className="space-y-3">
            <div className="h-10 bg-slate-100 rounded-xl animate-pulse" />
            <div className="h-12 bg-slate-100 rounded-xl animate-pulse" />
          </div>
          <div className="space-y-2.5">
            <div className="h-20 bg-slate-100 rounded-xl animate-pulse" />
            <div className="h-11 bg-emerald-100 rounded-xl animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}
