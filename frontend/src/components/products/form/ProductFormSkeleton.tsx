'use client';

import React from 'react';

export default function ProductFormSkeleton() {
  return (
    <div className="space-y-6 font-sans animate-pulse" aria-busy="true" aria-label="Loading product form">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-gray-200" />
        <div className="space-y-1.5">
          <div className="h-6 w-48 bg-gray-200 rounded-lg" />
          <div className="h-3.5 w-72 bg-gray-100 rounded" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-gray-200/80 p-6 shadow-2xs space-y-6">
          <div className="h-7 w-40 bg-gray-200 rounded-lg" />
          <div className="space-y-4">
            <div className="h-11 w-full bg-gray-100 rounded-xl" />
            <div className="h-11 w-full bg-gray-100 rounded-xl" />
            <div className="h-11 w-full bg-gray-100 rounded-xl" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="h-12 bg-gray-100 rounded-xl" />
              <div className="h-12 bg-gray-100 rounded-xl" />
              <div className="h-12 bg-gray-100 rounded-xl" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="h-12 bg-gray-100 rounded-xl" />
              <div className="h-12 bg-gray-100 rounded-xl" />
              <div className="h-12 bg-gray-100 rounded-xl" />
            </div>
            <div className="h-32 w-full bg-gray-100 rounded-xl" />
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-2xl border border-gray-200/80 p-5 shadow-2xs space-y-4">
          <div className="h-5 w-32 bg-gray-200 rounded" />
          <div className="h-36 w-full bg-blue-50/70 rounded-2xl" />
          <div className="h-5 w-48 bg-gray-200 rounded" />
          <div className="space-y-2.5 pt-2 border-t border-gray-100">
            <div className="h-4 w-full bg-gray-100 rounded" />
            <div className="h-4 w-full bg-gray-100 rounded" />
            <div className="h-4 w-full bg-gray-100 rounded" />
            <div className="h-4 w-full bg-gray-100 rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}
