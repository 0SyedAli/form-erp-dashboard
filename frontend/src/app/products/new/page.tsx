'use client';

import React, { Suspense } from 'react';
import NewProductClient from './NewProductClient';
import ProductFormSkeleton from '@/components/products/form/ProductFormSkeleton';

export default function NewProductPage() {
  return (
    <Suspense fallback={<ProductFormSkeleton />}>
      <NewProductClient />
    </Suspense>
  );
}
