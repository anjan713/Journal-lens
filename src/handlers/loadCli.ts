/**
 * loadCli — the composition root for `npm run load`.
 *
 * Thin entrypoint: load config, wire concrete deps, run the service, print a
 * report. No SQL, no business logic — it only validates/wires/delegates/formats
 * and exits non-zero on any CleaningError.
 */

import { loadConfig } from '../config/files.js';
import { LocalFileLocator } from '../repositories/fileLocator.js';
import { DuckDBQueryEngine } from '../repositories/queryEngine.js';
import { CleaningService } from '../services/cleaningService.js';
import type { CleaningReport } from '../services/cleaningService.js';
import { CleaningError } from '../domain/errors.js';

function sum(reports: CleaningReport[], pick: (r: CleaningReport) => number): number {
  return reports.reduce((acc, r) => acc + pick(r), 0);
}

function formatReports(reports: CleaningReport[]): string {
  const header = ['file', 'kept', 'quarantined', 'refunds', 'large', 'zeros'];
  const rows = reports.map((r) => [
    r.logicalName,
    r.kept,
    r.quarantined,
    r.refunds,
    r.largeTransfers,
    r.zeros,
  ]);
  const totals = [
    'TOTAL',
    sum(reports, (r) => r.kept),
    sum(reports, (r) => r.quarantined),
    sum(reports, (r) => r.refunds),
    sum(reports, (r) => r.largeTransfers),
    sum(reports, (r) => r.zeros),
  ];
  return [header, ...rows, totals].map((cols) => cols.join('\t')).join('\n');
}

export async function main(): Promise<void> {
  const config = loadConfig();
  const locator = new LocalFileLocator({
    rawDir: config.rawDir,
    cleanDir: config.cleanDir,
    quarantineDir: config.quarantineDir,
  });
  await locator.ensureOutputDirs();

  const engine = await DuckDBQueryEngine.create();
  try {
    const service = new CleaningService(engine, locator);
    const reports = await service.cleanAll(config.specs);
    console.log(formatReports(reports));
  } finally {
    await engine.close();
  }
}

main().catch((err: unknown) => {
  if (err instanceof CleaningError) {
    console.error(`[load] ${err.name}: ${err.message}`);
  } else {
    console.error('[load] Unexpected error:', err);
  }
  process.exitCode = 1;
});
