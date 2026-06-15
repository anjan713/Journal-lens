import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

import { DuckDBQueryEngine } from '../repositories/queryEngine.js';
import { LocalFileLocator } from '../repositories/fileLocator.js';
import { CleaningService } from '../services/cleaningService.js';
import type { CleaningReport } from '../services/cleaningService.js';
import { deriveFiscalPeriod } from '../domain/fiscalPeriod.js';
import type { SourceFileSpec } from '../domain/sourceSpec.js';

// Real in-memory DuckDB over a synthetic fixture: proves every rule end-to-end
// AND that the SQL FMonth math matches deriveFiscalPeriod (no drift).
const here = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.join(here, '..', 'test', 'fixtures');

const FIXTURE: SourceFileSpec = {
  logicalName: 'fy2022-fixture',
  rawFileName: 'fy2022-fixture.csv',
  expectedFy: 2022,
};

async function sha256(file: string): Promise<string> {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

describe('cleaning pipeline (real in-memory DuckDB over fixtures)', () => {
  let tmp: string;
  let engine: DuckDBQueryEngine;
  let locator: LocalFileLocator;
  let report: CleaningReport;
  let rows: Array<Record<string, unknown>>;
  let rawHashBefore: string;

  beforeAll(async () => {
    rawHashBefore = await sha256(path.join(fixturesDir, FIXTURE.rawFileName));

    tmp = await mkdtemp(path.join(os.tmpdir(), 'jl-clean-'));
    locator = new LocalFileLocator({
      rawDir: fixturesDir,
      cleanDir: path.join(tmp, 'clean'),
      quarantineDir: path.join(tmp, 'quarantine'),
    });
    await locator.ensureOutputDirs();

    engine = await DuckDBQueryEngine.create();
    const service = new CleaningService(engine, locator);
    report = await service.cleanFile(FIXTURE);

    const cleanPath = locator.cleanPath(FIXTURE).replace(/'/g, "''");
    rows = await engine.query(
      `SELECT * FROM read_parquet('${cleanPath}') ORDER BY fmonth`,
    );
  });

  afterAll(async () => {
    await engine.close();
    await rm(tmp, { recursive: true, force: true });
  });

  it('keeps the four FY2022 rows and quarantines the lone FY2023 row (rule 8)', () => {
    expect(report.kept).toBe(4);
    expect(report.quarantined).toBe(1);
    expect(rows).toHaveLength(4);
  });

  it('trims agency and vendor padding (rules 2/4)', () => {
    for (const r of rows) {
      expect(r.agency).toBe((r.agency as string).trim());
      expect(r.vendor).toBe((r.vendor as string).trim());
    }
    expect(rows.some((r) => r.vendor === 'MOLINA HEALTHCARE')).toBe(true);
  });

  it('preserves a quoted-comma category intact and trimmed (rule 3)', () => {
    const categories = rows.map((r) => r.category);
    expect(categories).toContain('Grants, Benefits & Client Services');
  });

  it('parses the BOM header so bien is readable (rule 5)', () => {
    for (const r of rows) {
      expect(r.bien).toBe('2021-23');
    }
  });

  it('derives fiscal fields exactly matching deriveFiscalPeriod (rule 1, no drift)', () => {
    for (const r of rows) {
      const fmonth = Number(r.fmonth);
      const expected = deriveFiscalPeriod(fmonth);
      expect(Number(r.fiscal_month)).toBe(expected.fiscalMonth);
      expect(Number(r.fiscal_year)).toBe(expected.fiscalYear);
      expect(String(r.period_date)).toBe(expected.periodDate);
    }
  });

  it('tags the refund and the ≥$100M transfer (rules 6/7)', () => {
    const refund = rows.find((r) => Number(r.fmonth) === 12);
    expect(refund?.is_refund).toBe(true);
    expect(refund?.is_large_transfer).toBe(false);

    const giant = rows.find((r) => Number(r.fmonth) === 6);
    expect(giant?.is_large_transfer).toBe(true);
    expect(giant?.is_refund).toBe(false);
  });

  it('keeps the zero-dollar row and tags it (never dropped)', () => {
    const zero = rows.find((r) => Number(r.fmonth) === 3);
    expect(zero).toBeDefined();
    expect(zero?.is_zero_amount).toBe(true);
  });

  it('leaves the raw fixture byte-identical (read-only source-of-truth)', async () => {
    const rawHashAfter = await sha256(path.join(fixturesDir, FIXTURE.rawFileName));
    expect(rawHashAfter).toBe(rawHashBefore);
  });
});
