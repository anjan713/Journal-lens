/**
 * FileLocator — maps a logical source spec to filesystem paths (ISP/DIP).
 *
 * `LocalFileLocator` resolves raw/clean/quarantine paths on the local disk and
 * enforces the raw-never-mutated guard on construction. A future
 * `GcsFileLocator` could return `gs://…` URIs and the same SQL would work via
 * DuckDB httpfs — no service change (OCP).
 */

import { access, mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { SourceFileSpec } from '../domain/sourceSpec.js';
import { assertNotUnderRaw } from '../domain/paths.js';

export interface FileLocator {
  rawPath(spec: SourceFileSpec): string;
  cleanPath(spec: SourceFileSpec): string;
  quarantinePath(spec: SourceFileSpec): string;
  rawExists(spec: SourceFileSpec): Promise<boolean>;
}

export interface LocalDirs {
  rawDir: string;
  cleanDir: string;
  quarantineDir: string;
}

export class LocalFileLocator implements FileLocator {
  private readonly rawDir: string;
  private readonly cleanDir: string;
  private readonly quarantineDir: string;

  constructor(dirs: LocalDirs) {
    this.rawDir = dirs.rawDir;
    this.cleanDir = dirs.cleanDir;
    this.quarantineDir = dirs.quarantineDir;

    // Guard: outputs must never resolve inside the raw (source-of-truth) dir.
    assertNotUnderRaw(this.cleanDir, this.rawDir);
    assertNotUnderRaw(this.quarantineDir, this.rawDir);
  }

  /** Create the output directories if they do not yet exist. */
  async ensureOutputDirs(): Promise<void> {
    await mkdir(this.cleanDir, { recursive: true });
    await mkdir(this.quarantineDir, { recursive: true });
  }

  rawPath(spec: SourceFileSpec): string {
    return path.join(this.rawDir, spec.rawFileName);
  }

  cleanPath(spec: SourceFileSpec): string {
    return path.join(this.cleanDir, `${spec.logicalName}.parquet`);
  }

  quarantinePath(spec: SourceFileSpec): string {
    return path.join(this.quarantineDir, `${spec.logicalName}.quarantine.parquet`);
  }

  async rawExists(spec: SourceFileSpec): Promise<boolean> {
    try {
      await access(this.rawPath(spec));
      return true;
    } catch {
      return false;
    }
  }
}
