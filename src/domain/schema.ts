/**
 * Schema contract for the OFM vendor-payment data.
 *
 * Pure domain types — no imports from repositories or services. Defines the raw
 * CSV header names (preserved exactly, including original casing), the cleaned
 * row shape handed to the P2 query layer, and the column order the SQL builder
 * projects.
 *
 * Cleaning never *renames* a field — `Agency` keeps its meaning; only padding is
 * removed and time/tag/provenance fields are derived alongside.
 */

/** The 11 raw CSV header names, verbatim (first column carries a BOM in the file). */
export const RAW_COLUMNS = [
  'Bien',
  'FY',
  'FMonth',
  'Agy',
  'Agency',
  'Object',
  'Category',
  'Subobj',
  'SubCategory',
  'Vendor',
  'Amount',
] as const;

export type RawColumn = (typeof RAW_COLUMNS)[number];

/**
 * One cleaned payment row: trimmed + typed raw fields, plus derived time fields,
 * honesty tags, and per-build provenance.
 */
export interface CleanedRow {
  // Raw fields — trimmed and cast, never renamed.
  bien: string; // biennium label e.g. '2021-23' — kept as text (never math'd on)
  fy: number;
  fmonth: number;
  agy: string;
  agency: string;
  object: string;
  category: string;
  subcategory: string;
  subobj: string;
  vendor: string;
  amount: number;

  // Derived time fields (🔴 Rule 1) — FMonth is a biennium counter, not a month.
  fiscal_month: number; // 1..12 within the fiscal year
  fiscal_year: number; // 2022 or 2023
  period_date: string; // 'YYYY-MM-01' (first day of the mapped calendar month)

  // Honesty tags (🟡 Rules 6/7 + zeros) — money is tagged, never dropped.
  is_refund: boolean;
  is_large_transfer: boolean;
  is_zero_amount: boolean;

  // Provenance for drilldown / citations.
  row_id: string;
  source_file: string;
}

/**
 * Column order the SQL projection emits (and the Parquet stores). Keep aligned
 * with `CleanedRow` so P2 readers and the SQL builder agree.
 */
export const CLEANED_COLUMN_ORDER: ReadonlyArray<keyof CleanedRow> = [
  'bien',
  'fy',
  'fmonth',
  'agy',
  'agency',
  'object',
  'category',
  'subcategory',
  'subobj',
  'vendor',
  'amount',
  'fiscal_month',
  'fiscal_year',
  'period_date',
  'is_refund',
  'is_large_transfer',
  'is_zero_amount',
  'row_id',
  'source_file',
];
