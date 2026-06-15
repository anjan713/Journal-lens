/**
 * The cleaning contract, expressed in DuckDB SQL (pure string builders).
 *
 * No DuckDB import here — these functions only build SQL strings, so they are
 * unit-testable by asserting on the generated text. The FMonth math MUST mirror
 * `domain/fiscalPeriod.deriveFiscalPeriod`; the integration test cross-checks the
 * two encodings against each other so they cannot drift.
 *
 * Rules encoded:
 *  - 🔴 2/3/4: trim every text field (read via a real CSV parser → quoted commas safe).
 *  - 🔴 5: BOM stripped natively by DuckDB read_csv.
 *  - 🔴 1: FMonth → fiscal_month / fiscal_year / period_date (biennium from Jul 2021).
 *  - 🟡 6/7 + zeros: is_refund / is_large_transfer ($100M, inclusive) / is_zero_amount.
 *  - 🟡 8: FY assertion — clean keeps matching-FY rows; quarantine keeps the rest.
 *  - Amount cast with CAST (not TRY_CAST) so a bad value fails loudly.
 */

import { CLEANED_COLUMN_ORDER } from '../domain/schema.js';
import type { SourceFileSpec } from '../domain/sourceSpec.js';
import { escapeSqlPath } from '../domain/paths.js';

const AMOUNT = 'CAST(trim("Amount") AS DECIMAL(18,2))';
const FMONTH = 'CAST(trim("FMonth") AS INTEGER)';

/** `read_csv(...)` table expression: real parser, BOM-safe, all columns as text. */
export function buildReadCsv(rawPath: string): string {
  return `read_csv(${escapeSqlPath(rawPath)}, header=true, all_varchar=true)`;
}

/**
 * Per-column SQL expressions. Keyed by cleaned column name so the projection
 * stays aligned with `CLEANED_COLUMN_ORDER` / `CleanedRow` (Open/Closed: add a
 * column in one place).
 */
function columnExpressions(spec: SourceFileSpec): Record<string, string> {
  return {
    bien: 'trim("Bien")',
    fy: 'CAST(trim("FY") AS INTEGER)',
    fmonth: FMONTH,
    agy: 'trim("Agy")',
    agency: 'trim("Agency")',
    object: 'trim("Object")',
    category: 'trim("Category")',
    subcategory: 'trim("SubCategory")',
    subobj: 'trim("Subobj")',
    vendor: 'trim("Vendor")',
    amount: AMOUNT,
    // 🔴 Rule 1 — same arithmetic as deriveFiscalPeriod (integer `//` and `%`).
    fiscal_month: `(((${FMONTH} - 1) % 12) + 1)`,
    fiscal_year: `(2022 + ((${FMONTH} - 1) // 12))`,
    period_date: `strftime(DATE '2021-07-01' + (${FMONTH} - 1) * INTERVAL 1 MONTH, '%Y-%m-%d')`,
    // 🟡 honesty tags.
    is_refund: `(${AMOUNT} < 0)`,
    is_large_transfer: `(${AMOUNT} >= 100000000)`,
    is_zero_amount: `(${AMOUNT} = 0)`,
    // Provenance (per-build surrogate row_id).
    row_id: `('${spec.logicalName}-' || CAST(row_number() OVER () AS VARCHAR))`,
    source_file: `'${spec.logicalName}'`,
  };
}

/** The full cleaning projection (no FY filter) over the raw CSV. */
export function buildCleanSelect(spec: SourceFileSpec, rawPath: string): string {
  const exprs = columnExpressions(spec);
  const projection = CLEANED_COLUMN_ORDER.map((col) => {
    const expr = exprs[col as string];
    if (!expr) throw new Error(`No SQL expression for cleaned column '${col}'`);
    return `  ${expr} AS ${col as string}`;
  }).join(',\n');
  return `SELECT\n${projection}\nFROM ${buildReadCsv(rawPath)}`;
}

/** COPY the matching-FY rows (🟡 Rule 8) to the clean Parquet. */
export function buildCleanCopy(
  spec: SourceFileSpec,
  rawPath: string,
  cleanOut: string,
): string {
  const select = buildCleanSelect(spec, rawPath);
  return `COPY (\n${select}\nWHERE CAST(trim("FY") AS INTEGER) = ${spec.expectedFy}\n) TO ${escapeSqlPath(
    cleanOut,
  )} (FORMAT PARQUET)`;
}

/** COPY the FY-mismatch rows to the quarantine Parquet (never dropped). */
export function buildQuarantineCopy(
  spec: SourceFileSpec,
  rawPath: string,
  quarantineOut: string,
): string {
  const select = buildCleanSelect(spec, rawPath);
  return `COPY (\n${select}\nWHERE CAST(trim("FY") AS INTEGER) <> ${spec.expectedFy}\n) TO ${escapeSqlPath(
    quarantineOut,
  )} (FORMAT PARQUET)`;
}

/** Summary counts read back from the clean Parquet. */
export function buildSummarySql(cleanOut: string): string {
  return `SELECT
  count(*) AS kept,
  count(*) FILTER (WHERE is_refund) AS refunds,
  count(*) FILTER (WHERE is_large_transfer) AS large_transfers,
  count(*) FILTER (WHERE is_zero_amount) AS zeros
FROM read_parquet(${escapeSqlPath(cleanOut)})`;
}

/** Quarantine row count read back from the quarantine Parquet. */
export function buildQuarantineCountSql(quarantineOut: string): string {
  return `SELECT count(*) AS quarantined FROM read_parquet(${escapeSqlPath(quarantineOut)})`;
}
