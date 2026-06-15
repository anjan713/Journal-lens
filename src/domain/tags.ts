/**
 * 🟡 Rules 6/7 + zeros — honesty tags on `Amount`.
 *
 * Money is never dropped; it is tagged so downstream tools treat it honestly:
 * refunds don't read as scandals, recurring giant capitations don't read as
 * anomalies, and zero-dollar rows stay countable.
 *
 * The SQL builder re-expresses these exact thresholds; keep them in sync.
 * A row is at most one of zero / refund / large (the categories don't overlap).
 */

/** APPROVED large-transfer threshold: $100M. Inclusive — exactly $100M is large. */
export const LARGE_TRANSFER_THRESHOLD = 100_000_000;

/** Negative amounts are refunds (net to true spending). */
export function isRefund(amount: number): boolean {
  return amount < 0;
}

/** Amounts ≥ $100M are possible transfers (e.g. HCA → Molina capitation). */
export function isLargeTransfer(amount: number): boolean {
  return amount >= LARGE_TRANSFER_THRESHOLD;
}

/** Zero-dollar rows are kept and ignored in most charts unless needed. */
export function isZeroAmount(amount: number): boolean {
  return amount === 0;
}
