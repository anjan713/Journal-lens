/**
 * The known OFM source files and their expected fiscal year.
 *
 * Raw filenames contain spaces and parentheses and must NOT be renamed — the SQL
 * builder single-quotes them. `expectedFy` drives the load-time FY assertion
 * (🟡 Rule 8): rows whose `FY` differs are quarantined, never silently dropped.
 */

export interface SourceFileSpec {
  /** Stable internal handle used for output filenames and `source_file`. */
  logicalName: string;
  /** Exact raw CSV filename on disk (spaces/parens preserved). */
  rawFileName: string;
  /** The only FY this file should contain; mismatches are quarantined. */
  expectedFy: number;
}

export const SOURCE_FILES: ReadonlyArray<SourceFileSpec> = [
  {
    logicalName: 'fy2022',
    rawFileName: 'Vendor-Payments_2021-23(FY 2022).csv',
    expectedFy: 2022,
  },
  {
    logicalName: 'fy2023',
    rawFileName: 'Vendor-Payments_2021-23(FY 2023).csv',
    expectedFy: 2023,
  },
];
