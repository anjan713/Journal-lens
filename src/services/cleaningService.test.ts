import { describe, it, expect } from 'vitest';
import { CleaningService } from './cleaningService.js';
import type { QueryEngine } from '../repositories/queryEngine.js';
import type { FileLocator } from '../repositories/fileLocator.js';
import type { SourceFileSpec } from '../domain/sourceSpec.js';
import { MissingSourceFileError } from '../domain/errors.js';

const SPEC: SourceFileSpec = {
  logicalName: 'fy2022',
  rawFileName: 'X.csv',
  expectedFy: 2022,
};

class FakeFileLocator implements FileLocator {
  exists = true;
  rawPath(): string {
    return '/raw/X.csv';
  }
  cleanPath(): string {
    return '/clean/fy2022.parquet';
  }
  quarantinePath(): string {
    return '/quarantine/fy2022.parquet';
  }
  async rawExists(): Promise<boolean> {
    return this.exists;
  }
}

class FakeQueryEngine implements QueryEngine {
  execCalls: string[] = [];
  async exec(sql: string): Promise<void> {
    this.execCalls.push(sql);
  }
  async query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    if (sql.includes('quarantined')) {
      return [{ quarantined: 1 }] as T[];
    }
    return [{ kept: 4, refunds: 1, large_transfers: 1, zeros: 1 }] as T[];
  }
  async close(): Promise<void> {}
}

describe('CleaningService', () => {
  it('throws MissingSourceFileError when the raw file is absent', async () => {
    const locator = new FakeFileLocator();
    locator.exists = false;
    const service = new CleaningService(new FakeQueryEngine(), locator);
    await expect(service.cleanFile(SPEC)).rejects.toBeInstanceOf(MissingSourceFileError);
  });

  it('writes the clean copy, then the quarantine copy, then summarizes', async () => {
    const engine = new FakeQueryEngine();
    const service = new CleaningService(engine, new FakeFileLocator());

    const report = await service.cleanFile(SPEC);

    expect(engine.execCalls).toHaveLength(2);
    expect(engine.execCalls[0]).toContain('= 2022'); // clean copy first
    expect(engine.execCalls[1]).toContain('<> 2022'); // quarantine copy second
    expect(report).toEqual({
      logicalName: 'fy2022',
      kept: 4,
      quarantined: 1,
      refunds: 1,
      largeTransfers: 1,
      zeros: 1,
    });
  });

  it('normalizes BigInt count aggregates to numbers', async () => {
    class BigIntEngine extends FakeQueryEngine {
      override async query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
        if (sql.includes('quarantined')) {
          return [{ quarantined: 2n }] as T[];
        }
        return [{ kept: 4n, refunds: 0n, large_transfers: 0n, zeros: 0n }] as T[];
      }
    }
    const service = new CleaningService(new BigIntEngine(), new FakeFileLocator());

    const report = await service.cleanFile(SPEC);

    expect(report.kept).toBe(4);
    expect(report.quarantined).toBe(2);
  });

  it('cleans every spec sequentially via cleanAll', async () => {
    const service = new CleaningService(new FakeQueryEngine(), new FakeFileLocator());
    const reports = await service.cleanAll([SPEC, { ...SPEC, logicalName: 'fy2023' }]);
    expect(reports).toHaveLength(2);
    expect(reports.map((r) => r.logicalName)).toEqual(['fy2022', 'fy2023']);
  });
});
