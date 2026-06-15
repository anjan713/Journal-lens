/**
 * 🔴 Rule 1 — FMonth normalization (the single source of truth).
 *
 * Raw `FMonth` is a 24-month *biennium* counter, not a calendar month. The
 * biennium starts July 2021 (Washington fiscal years run July → June):
 *
 *   FMonth 01 = Jul 2021 … FMonth 12 = Jun 2022   (FY2022)
 *   FMonth 13 = Jul 2022 … FMonth 24 = Jun 2023   (FY2023)
 *
 * The SQL builder (`services/cleaningSql.ts`) re-expresses this SAME mapping in
 * SQL; the integration test cross-checks SQL output against this function so the
 * two encodings cannot drift.
 *
 * Pure domain logic — depends only on `errors`, nothing from repos/services.
 */

import { CleaningError } from './errors.js';

/** First calendar month of the biennium: July 2021. */
export const BIENNIUM_START = { year: 2021, month: 7 } as const;

/** Lowest / highest valid FMonth (24-month biennium counter). */
export const MIN_FMONTH = 1;
export const MAX_FMONTH = 24;

export interface FiscalPeriod {
  fiscalMonth: number; // 1..12 within the fiscal year
  fiscalYear: number; // 2022 or 2023
  periodDate: string; // 'YYYY-MM-01'
}

/**
 * Map a biennium FMonth (1..24) to its fiscal month, fiscal year, and the first
 * day of the mapped calendar month.
 *
 * @throws {CleaningError} if `fmonth` is not an integer in [1, 24].
 */
export function deriveFiscalPeriod(fmonth: number): FiscalPeriod {
  if (!Number.isInteger(fmonth) || fmonth < MIN_FMONTH || fmonth > MAX_FMONTH) {
    throw new CleaningError(
      `FMonth out of range: expected integer ${MIN_FMONTH}..${MAX_FMONTH}, got ${fmonth}`,
    );
  }

  const fiscalMonth = ((fmonth - 1) % 12) + 1;
  const fiscalYear = 2022 + Math.floor((fmonth - 1) / 12);

  // Calendar month = BIENNIUM_START shifted by (fmonth - 1) months.
  const monthIndexFromStart = BIENNIUM_START.month - 1 + (fmonth - 1); // 0-based
  const calendarYear = BIENNIUM_START.year + Math.floor(monthIndexFromStart / 12);
  const calendarMonth = (monthIndexFromStart % 12) + 1; // 1..12

  const periodDate = `${calendarYear}-${String(calendarMonth).padStart(2, '0')}-01`;

  return { fiscalMonth, fiscalYear, periodDate };
}
