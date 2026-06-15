import { describe, it, expect } from 'vitest';
import {
  isRefund,
  isLargeTransfer,
  isZeroAmount,
  LARGE_TRANSFER_THRESHOLD,
} from './tags.js';

// 🟡 Rules 6/7 + zeros — money is tagged, never dropped; categories don't overlap.
describe('amount tags', () => {
  it('flags a negative amount as a refund only', () => {
    expect(isRefund(-1)).toBe(true);
    expect(isLargeTransfer(-1)).toBe(false);
    expect(isZeroAmount(-1)).toBe(false);
  });

  it('flags zero as zeroAmount, not refund or large', () => {
    expect(isZeroAmount(0)).toBe(true);
    expect(isRefund(0)).toBe(false);
    expect(isLargeTransfer(0)).toBe(false);
  });

  it('does not flag $99,999,999.99 as large', () => {
    expect(isLargeTransfer(99_999_999.99)).toBe(false);
  });

  it('flags exactly $100M as large (inclusive boundary)', () => {
    expect(LARGE_TRANSFER_THRESHOLD).toBe(100_000_000);
    expect(isLargeTransfer(100_000_000)).toBe(true);
  });

  it('flags above $100M as large', () => {
    expect(isLargeTransfer(100_000_001)).toBe(true);
  });
});
