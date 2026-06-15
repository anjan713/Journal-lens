/**
 * CleaningService — orchestrates read → clean → quarantine → summarize.
 *
 * Depends only on the `QueryEngine` and `FileLocator` interfaces (LAYERED_DI):
 * no DuckDB import, no `fs`, no `console`. The handler formats output; the
 * service returns a structured `CleaningReport`.
 */

import type { QueryEngine } from '../repositories/queryEngine.js';
import type { FileLocator } from '../repositories/fileLocator.js';
import type { SourceFileSpec } from '../domain/sourceSpec.js';
import { MissingSourceFileError } from '../domain/errors.js';
import {
  buildCleanCopy,
  buildQuarantineCopy,
  buildSummarySql,
  buildQuarantineCountSql,
} from './cleaningSql.js';

export interface CleaningReport {
  logicalName: string;
  kept: number;
  quarantined: number;
  refunds: number;
  largeTransfers: number;
  zeros: number;
}

interface SummaryRow {
  kept: number | bigint;
  refunds: number | bigint;
  large_transfers: number | bigint;
  zeros: number | bigint;
}

interface QuarantineRow {
  quarantined: number | bigint;
}

/** DuckDB count aggregates may come back as BigInt; normalize to number. */
function toNumber(value: number | bigint | undefined): number {
  return typeof value === 'bigint' ? Number(value) : (value ?? 0);
}

export class CleaningService {
  constructor(
    private readonly engine: QueryEngine,
    private readonly locator: FileLocator,
  ) {}

  /** Clean one source file: write clean + quarantine Parquet, return its report. */
  async cleanFile(spec: SourceFileSpec): Promise<CleaningReport> {
    if (!(await this.locator.rawExists(spec))) {
      throw new MissingSourceFileError(
        `Raw source file not found for '${spec.logicalName}': ${this.locator.rawPath(spec)}`,
      );
    }

    const rawPath = this.locator.rawPath(spec);
    const cleanPath = this.locator.cleanPath(spec);
    const quarantinePath = this.locator.quarantinePath(spec);

    // Write outputs before summarizing — the summary reads the Parquet back.
    await this.engine.exec(buildCleanCopy(spec, rawPath, cleanPath));
    await this.engine.exec(buildQuarantineCopy(spec, rawPath, quarantinePath));

    const [q] = await this.engine.query<QuarantineRow>(
      buildQuarantineCountSql(quarantinePath),
    );
    const [s] = await this.engine.query<SummaryRow>(buildSummarySql(cleanPath));

    return {
      logicalName: spec.logicalName,
      kept: toNumber(s?.kept),
      quarantined: toNumber(q?.quarantined),
      refunds: toNumber(s?.refunds),
      largeTransfers: toNumber(s?.large_transfers),
      zeros: toNumber(s?.zeros),
    };
  }

  /** Clean every source file sequentially. */
  async cleanAll(specs: ReadonlyArray<SourceFileSpec>): Promise<CleaningReport[]> {
    const reports: CleaningReport[] = [];
    for (const spec of specs) {
      reports.push(await this.cleanFile(spec));
    }
    return reports;
  }
}
