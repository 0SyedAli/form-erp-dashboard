/**
 * POS Invoice Date Helpers
 * Pure, timezone-safe utilities for backdating POS invoices while preserving live creation time.
 */

/**
 * Returns today's date in local YYYY-MM-DD format (avoids UTC midnight shifts).
 */
export function getLocalTodayYmd(referenceNow: Date = new Date()): string {
  const y = referenceNow.getFullYear();
  const m = String(referenceNow.getMonth() + 1).padStart(2, '0');
  const day = String(referenceNow.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Formats a YYYY-MM-DD date into a compact badge like "28 Nov".
 */
export function formatCompactDateBadge(ymd: string): string {
  const parts = ymd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return ymd;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

/**
 * Combines a user-selected previous date (YYYY-MM-DD) with the exact live local time
 * at the moment of invoice creation. Rejects invalid or future dates by falling back to `now`.
 */
export function buildInvoiceTimestamp(
  selectedDateYmd?: string | null,
  referenceNow?: Date
): Date {
  const now = referenceNow ? new Date(referenceNow.getTime()) : new Date();
  if (!selectedDateYmd) return now;

  const parts = selectedDateYmd.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return now;

  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31) return now;

  const combined = new Date(
    year,
    month - 1,
    day,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds()
  );

  // Verify calendar validity (e.g. rejects Feb 30 rollover) and disallow future dates
  if (
    isNaN(combined.getTime()) ||
    combined.getFullYear() !== year ||
    combined.getMonth() !== month - 1 ||
    combined.getDate() !== day ||
    combined.getTime() > now.getTime() + 60_000
  ) {
    return now;
  }

  return combined;
}
