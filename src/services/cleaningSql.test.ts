import { describe, it, expect } from 'vitest';
import {
  buildReadCsv,
  buildCleanSelect,
  buildCleanCopy,
  buildQuarantineCopy,
} from './cleaningSql.js';
import type { SourceFileSpec } from '../domain/sourceSpec.js';

const SPEC: SourceFileSpec = {
  logicalName: 'fy2022',
  rawFileName: 'Vendor-Payments (FY 2022).csv',
  expectedFy: 2022,
};
const RAW = '/data/Vendor-Payments (FY 2022).csv';

describe('buildReadCsv', () => {
  it('uses a real parser with header + all_varchar (BOM-safe, trim-before-cast)', () => {
    const sql = buildReadCsv(RAW);
    expect(sql).toContain('read_csv(');
    expect(sql).toContain('header=true');
    expect(sql).toContain('all_varchar=true');
  });
});

describe('buildCleanSelect — encodes the cleaning contract', () => {
  const sql = buildCleanSelect(SPEC, RAW);

  it('trims text fields (rules 2/3/4)', () => {
    expect(sql).toContain('trim("Agency")');
    expect(sql).toContain('trim("Vendor")');
    expect(sql).toContain('trim("Category")');
  });

  it('casts Amount to DECIMAL(18,2) with CAST (fails loudly)', () => {
    expect(sql).toContain('CAST(trim("Amount") AS DECIMAL(18,2))');
  });

  it('derives fiscal month + period_date from FMonth (rule 1)', () => {
    expect(sql).toContain('% 12');
    expect(sql).toContain('INTERVAL');
  });

  it('tags large transfers at the $100M boundary (inclusive)', () => {
    expect(sql).toContain('>= 100000000');
  });
});

describe('buildCleanCopy / buildQuarantineCopy — FY routing (rule 8)', () => {
  const clean = buildCleanCopy(SPEC, RAW, '/out/clean/fy2022.parquet');
  const quarantine = buildQuarantineCopy(SPEC, RAW, '/out/q/fy2022.parquet');

  it('clean copy keeps only the matching FY and writes Parquet', () => {
    expect(clean).toContain('WHERE CAST(trim("FY") AS INTEGER) = 2022');
    expect(clean).toContain('FORMAT PARQUET');
  });

  it('quarantine copy keeps only the mismatched FY', () => {
    expect(quarantine).toContain('WHERE CAST(trim("FY") AS INTEGER) <> 2022');
  });

  it('never drops zero-dollar (or negative) rows — no amount filter', () => {
    expect(clean).not.toContain('> 0');
    expect(clean).not.toContain('<> 0');
  });
});
