/**
 * Resolve environment variables into directories + the source file specs.
 *
 * Defaults keep raw under `./data` (read-only source-of-truth) and outputs under
 * `./data/clean` and `./data/quarantine`.
 */

import { SOURCE_FILES } from '../domain/sourceSpec.js';
import type { SourceFileSpec } from '../domain/sourceSpec.js';

export interface LoadConfig {
  rawDir: string;
  cleanDir: string;
  quarantineDir: string;
  specs: ReadonlyArray<SourceFileSpec>;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): LoadConfig {
  return {
    rawDir: env.RAW_DATA_DIR ?? './data',
    cleanDir: env.CLEAN_DATA_DIR ?? './data/clean',
    quarantineDir: env.QUARANTINE_DATA_DIR ?? './data/quarantine',
    specs: SOURCE_FILES,
  };
}
