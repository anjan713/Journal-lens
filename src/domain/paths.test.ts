import { describe, it, expect } from 'vitest';
import { assertNotUnderRaw, escapeSqlPath } from './paths.js';
import { RawPathViolationError } from './errors.js';

describe('assertNotUnderRaw', () => {
  it('throws when the output path is inside the raw dir', () => {
    expect(() => assertNotUnderRaw('/data/raw/clean/out.parquet', '/data/raw')).toThrow(
      RawPathViolationError,
    );
  });

  it('throws when the output path equals the raw dir', () => {
    expect(() => assertNotUnderRaw('/data/raw', '/data/raw')).toThrow(
      RawPathViolationError,
    );
  });

  it('allows a sibling output dir', () => {
    expect(() => assertNotUnderRaw('/data/clean', '/data/raw')).not.toThrow();
  });
});

describe('escapeSqlPath', () => {
  it('single-quotes a path containing spaces and parentheses', () => {
    expect(escapeSqlPath('/x/Vendor-Payments (FY 2022).csv')).toBe(
      "'/x/Vendor-Payments (FY 2022).csv'",
    );
  });

  it("escapes an embedded single quote by doubling it", () => {
    expect(escapeSqlPath("/x/o'brien.csv")).toBe("'/x/o''brien.csv'");
  });
});
