import { describe, it, expect } from 'vitest';
import {
  buildInvoiceTimestamp,
  getLocalTodayYmd,
  formatCompactDateBadge,
} from '../lib/pos/invoiceDate';

describe('POS Invoice Backdate Utilities', () => {
  it('merges previous YYYY-MM-DD date with exact live creation time', () => {
    const mockNow = new Date(2026, 11, 1, 14, 35, 42, 789); // 2026-12-01 14:35:42.789
    const result = buildInvoiceTimestamp('2026-11-28', mockNow);

    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(10); // November (0-indexed)
    expect(result.getDate()).toBe(28);
    expect(result.getHours()).toBe(14);
    expect(result.getMinutes()).toBe(35);
    expect(result.getSeconds()).toBe(42);
    expect(result.getMilliseconds()).toBe(789);
  });

  it('returns live now when selectedDateYmd is null or empty', () => {
    const mockNow = new Date(2026, 11, 1, 9, 15, 0, 0);
    expect(buildInvoiceTimestamp(null, mockNow).getTime()).toBe(mockNow.getTime());
    expect(buildInvoiceTimestamp('', mockNow).getTime()).toBe(mockNow.getTime());
  });

  it('rejects future dates and falls back to live now', () => {
    const mockNow = new Date(2026, 11, 1, 9, 15, 0, 0);
    const result = buildInvoiceTimestamp('2026-12-05', mockNow);
    expect(result.getTime()).toBe(mockNow.getTime());
  });

  it('rejects impossible calendar dates like Feb 30 without rolling over', () => {
    const mockNow = new Date(2026, 11, 1, 9, 15, 0, 0);
    const result = buildInvoiceTimestamp('2026-02-30', mockNow);
    expect(result.getTime()).toBe(mockNow.getTime());
  });

  it('formats local today YYYY-MM-DD cleanly without UTC shift', () => {
    const lateNightLocal = new Date(2026, 11, 1, 0, 15, 0, 0); // 00:15 local
    expect(getLocalTodayYmd(lateNightLocal)).toBe('2026-12-01');
  });

  it('formats compact date badge accurately', () => {
    expect(formatCompactDateBadge('2026-11-28')).toBe('28 Nov');
  });
});
