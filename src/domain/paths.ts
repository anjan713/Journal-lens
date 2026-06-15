/**
 * Raw-never-mutated guard + SQL path escaping.
 *
 * The pipeline only ever issues `read_csv` against the raw dir and `COPY ... TO`
 * against clean/quarantine. This guard is defensive: it ensures a
 * misconfiguration can never point an output path inside the raw dir, so the
 * source-of-truth CSVs cannot be overwritten.
 */

import path from 'node:path';
import { RawPathViolationError } from './errors.js';

/**
 * Assert `outputPath` does not resolve to a location inside `rawDir`.
 *
 * @throws {RawPathViolationError} if the output would land under the raw dir.
 */
export function assertNotUnderRaw(outputPath: string, rawDir: string): void {
  const absOutput = path.resolve(outputPath);
  const absRaw = path.resolve(rawDir);

  const relative = path.relative(absRaw, absOutput);
  const isInside =
    absOutput === absRaw ||
    (relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative));

  if (isInside) {
    throw new RawPathViolationError(
      `Refusing to write inside the raw data dir: '${absOutput}' is under '${absRaw}'`,
    );
  }
}

/**
 * Single-quote a filesystem path for safe interpolation into DuckDB SQL,
 * escaping embedded single quotes (SQL standard: double them).
 */
export function escapeSqlPath(p: string): string {
  return `'${p.replace(/'/g, "''")}'`;
}
