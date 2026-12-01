import { describe, it, expect } from 'vitest';
import { checkoutSchema } from './pos.schema.js';
import { SALE_TYPES, PAYMENT_ARRANGEMENTS } from '../../constants/index.js';

describe('POS Checkout Schema Validation', () => {
  const baseBody = {
    saleType: SALE_TYPES.WALK_IN,
    paymentArrangement: PAYMENT_ARRANGEMENTS.FULL,
    paymentMethod: 'CASH' as const,
    items: [{ sku: 'SKU-001', quantity: 1, unitPrice: 15000 }],
  };

  it('accepts checkout payload without invoiceDate', () => {
    const parsed = checkoutSchema.safeParse({ body: baseBody });
    expect(parsed.success).toBe(true);
  });

  it('accepts checkout payload with ISO invoiceDate string', () => {
    const iso = '2026-11-28T09:30:45.123Z';
    const parsed = checkoutSchema.safeParse({
      body: { ...baseBody, invoiceDate: iso },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.body.invoiceDate).toBe(iso);
    }
  });
});
