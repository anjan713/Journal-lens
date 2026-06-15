# Journal Lens v1 — Firebase Architecture Update

> **Author:** anjan.us2023@gmail.com
> **Captured:** 2026-06-14
> **Status:** v1 source-of-truth spec. This is the authoritative reference for v1 scope, architecture, and product rules.

## Product Goal

Build a web app for journalists to visually explore government spending data using graphs, trusted drill-downs, voice/text queries, and source-backed answers.

The v1 product focuses on answering:

* Which agencies paid which vendors?
* Which vendors received the most money?
* Which agency-vendor relationships changed between FY2022 and FY2023?
* Which payments look unusually large, negative, new, or worth investigating?
* What raw source rows support every number shown?

The core product is not a generic AI chatbot. It is a trustworthy spending investigation interface.

---

## Final v1 Architecture

```text
[ Browser / Client ]
    │
    ├── Firebase Hosting
    │
    ├── WebRTC ───────────────────────────► [ OpenAI Realtime API ]
    │
    ├── POST /api/realtime-token ─────────► [ Firebase Function / Cloud Run ]
    │
    ├── POST /api/tools/query ────────────► [ Firebase Function / Cloud Run + DuckDB ]
    │                                             │
    │                                             └── reads cleaned Parquet/CSV from Firebase Cloud Storage
    │
    └── POST /api/conversations ──────────► [ Firebase Function ]
                                                  │
                                                  └── saves chat history in Firestore
```

---

## Firebase Runtime Components

### 1. Firebase Hosting

Firebase Hosting serves the web app.

Responsibilities:

* Serve the frontend.
* Route `/api/**` requests to Firebase backend functions.
* Keep one public app domain.
* Support preview deployments later.

Example route structure:

```text
/
  Journalist dashboard UI

/api/realtime-token
  Creates short-lived OpenAI Realtime session token

/api/tools/query
  Runs safe read-only spending queries through DuckDB

/api/conversations
  Stores and retrieves chat history

/api/graph
  Returns graph nodes and edges for Relation Graph

/api/export
  Exports source rows or quote-card data
```

---

### 2. Firebase Cloud Functions or Cloud Run

Use Firebase Cloud Functions for simple API endpoints.

Use Cloud Run for DuckDB if Cloud Functions becomes too constrained.

Recommended split:

```text
Firebase Cloud Functions:
- realtime-token
- conversations
- lightweight graph metadata
- auth/access-code checks

Cloud Run:
- DuckDB query service
- large CSV/Parquet scans
- graph aggregation jobs
```

Reason:

DuckDB can work inside a serverless function for small/medium data, but Cloud Run gives better control over memory, timeout, filesystem, and warm containers.

---

### 3. Firebase Cloud Storage

Store raw and cleaned data files.

Recommended bucket layout:

```text
/storage
  /raw
    vendor-payments-fy2022.csv
    vendor-payments-fy2023.csv

  /clean
    vendor-payments-fy2022.parquet
    vendor-payments-fy2023.parquet

  /exports
    user-export-*.csv
```

The app should never mutate raw files.

Raw files are source-of-truth.

Cleaned Parquet files are optimized for query speed.

---

### 4. Firestore

Use Firestore instead of MongoDB for v1.

Firestore stores app data, not the spending dataset.

Firestore collections:

```text
/users
/sessions
/conversations
/query_logs
/saved_views
/access_codes
```

Firestore should store:

* Chat history
* User sessions
* Access-code usage
* Saved graph views
* Query logs
* Export history
* Consent status for voice usage

Firestore should not store every payment row. Payment data stays in Cloud Storage and is queried by DuckDB.

---

## OpenAI Realtime Voice Flow

The browser connects directly to OpenAI Realtime API using WebRTC.

The OpenAI API key must never be exposed to the browser.

Flow:

```text
1. User opens app.
2. User clicks "Start voice".
3. Browser calls POST /api/realtime-token.
4. Firebase backend creates a short-lived OpenAI Realtime session token.
5. Browser uses that token to connect to OpenAI Realtime API over WebRTC.
6. Realtime model can call approved tools.
7. Tool calls go back through /api/tools/query.
8. DuckDB returns source-backed numbers.
9. Assistant answers with citations and raw-row drilldown links.
```

---

## Voice Privacy Rule

Before enabling voice, show a one-time disclosure:

```text
Voice mode sends your audio to OpenAI for real-time transcription and response generation. You can use text mode instead at any time.
```

User must consent before voice starts.

Text mode must always be available.

English-only for v1.

---

## Tool Query Layer

The assistant must not directly invent SQL.

Use a guarded tool layer.

Recommended v1 approach:

```text
Fixed tools first:
- top_vendors
- agency_spend
- vendor_spend
- agency_vendor_edges
- year_over_year_change
- payment_outliers
- negative_payments
- raw_rows_for_metric

Guarded SQL escape hatch:
- read-only SELECT only
- approved tables only
- row limit required
- no writes
- no deletes
- no schema changes
- query logged
```

The product should support unexpected journalist questions, but every answer must remain traceable.

---

## Data Cleaning Rules

Apply these before loading into DuckDB.

| Issue                    | Rule                                                       |
| ------------------------ | ---------------------------------------------------------- |
| CRLF line endings        | Strip carriage returns on load                             |
| Amount field             | Trim whitespace and cast to number                         |
| Negative/refund payments | Keep them, tag as refund/negative                          |
| Exact duplicate rows     | Keep all rows, never silently drop money                   |
| New agencies             | Show "New in FY2023" badge                                 |
| Ended agencies           | Show "Ended after FY2022" badge                            |
| Net-negative totals      | Show as-is with "net of refunds" note                      |
| Giant payments           | Keep, but flag as possible transfer                        |
| Inflation                | Show nominal dollars only with disclaimer                  |
| Vendor names             | Keep raw names; resolve aliases only at query/display time |
| Agency names             | Use fuzzy/list matching, not vector search                 |
| Industry descriptions    | Do not generate or show in v1                              |

---

## Data Handling (verified against the raw CSVs)

> **Status:** verified 2026-06-14 by profiling both raw files with a real CSV parser, then **APPROVED 2026-06-14**. The findings below are confirmed against the actual data, not assumed. This section is the binding cleaning contract for Priority 1 — the loader must implement every 🔴 Must rule or the numbers are wrong.
>
> **Approved decisions:** large-transfer threshold = **$100M**; zero-dollar rows **kept** (ignored in most charts unless needed); vendor entity resolution **deferred**.

### Source files

| File | Data rows | FY values present | FMonth values present |
| ---- | ---------:| ----------------- | --------------------- |
| `Vendor-Payments_2021-23(FY 2022).csv` | 451,029 | only `2022` | `01`–`12` |
| `Vendor-Payments_2021-23(FY 2023).csv` | 484,824 | only `2023` | `13`–`24` |

Total: **935,853** data rows. 11 columns: `Bien, FY, FMonth, Agy, Agency, Object, Category, Subobj, SubCategory, Vendor, Amount`. Zero unparseable amounts.

### 🔴 Must — without these the numbers are wrong

| # | Field | Verified problem | Required cleaning | Why |
| - | ----- | ---------------- | ----------------- | --- |
| 1 | `FMonth` | It is a **24-month biennium counter, not a calendar month**. FY2022 = `01`–`12`, FY2023 = `13`–`24` (confirmed). | Derive `fiscal_month` (1–12) and a real `period_date`. See mapping below. | "Monthly trend for 2023" returns **empty** without it — the biggest trap in the dataset. |
| 2 | `Agency` | Trailing-space padded (`'Health Care Authority              '`); 444,803 / 451,029 rows in FY22 alone. | Trim every text field. | Padded vs unpadded group as **two different departments** → wrong totals. |
| 3 | `Category`, `SubCategory`, `Object`, `Subobj` | Trailing spaces **and** commas inside quotes (`"Grants, Benefits & Client Services"`). | Use a real CSV parser (DuckDB `read_csv`) + trim. | Naive comma-splitting shreds rows; padding fragments one category into many. |
| 4 | `Vendor` | Space-padded on **100%** of rows (451,029 / 451,029). | Trim. | Same grouping/search breakage as agencies. |
| 5 | Header BOM | First column is literally `'﻿Bien'` (UTF-8 BOM confirmed). | Read as `utf-8` and strip BOM (DuckDB handles this natively). | `Bien` / first column unreadable until stripped. |

**FMonth → date normalization (canonical rule).** The biennium starts **July 2021**. Washington State fiscal year runs **July → June**.

```text
FMonth 01 = Jul 2021   …   FMonth 12 = Jun 2022     (FY2022)
FMonth 13 = Jul 2022   …   FMonth 24 = Jun 2023     (FY2023)

fiscal_month = ((FMonth - 1) % 12) + 1        # 1..12 within the fiscal year
period_date  = first day of the mapped calendar month
```

Trend/time queries MUST filter and group on the derived `fiscal_month` / `period_date`, never on raw `FMonth`.

### 🟡 Should — affects honesty, not correctness

| # | Field | Verified | Rule |
| - | ----- | -------- | ---- |
| 6 | `Amount` negatives | FY22: **544** (min −$1,171,119) · FY23: **539** (min −$1,667,100) | Cast to number; **keep** negatives, tag `is_refund`. They net to true spending. Stops outlier mode flagging a refund as a scandal. |
| 7 | `Amount` giants | **50 payments ≥ $100M in FY22, 55 in FY23** (not "a few"). Largest: $744.5M (FY22), $795.3M (FY23) — **all Health Care Authority → MOLINA HEALTHCARE** (Medicaid managed-care capitation). | **Keep**, tag `is_large_transfer`. Outlier tool must treat these recurring HCA→Molina capitations as expected transfers, not anomalies — otherwise it surfaces 100+ legitimate payments as "suspicious." |
| 8 | `FY` consistency | Each file currently contains **only** its own year (no stray rows). | Keep as a **load-time assertion**: every row's `FY` must match the file's year; quarantine mismatches. Guards future data refreshes. |
| – | `Amount` zeros | Exactly **27 per year** in both files. | **Approved:** keep them; ignore in most charts/spend views unless specifically needed. Never silently dropped. |

### ⚪ Later — deliberately deferred (the vector-DB question)

`Vendor` names are inconsistent (`MICROSOFT CORP` vs `MICROSOFT CORPORATION`, typos). This is **entity resolution**, separate from the deterministic cleaning above. Decide fuzzy vs vector matching **after** a clean baseline exists — see [Vendor Name Resolution](#vendor-name-resolution) and [Vector Search Scope](#vector-search-scope). Until then: keep raw names, resolve only at query/display time, never merge.

### What is NOT cleaned (on purpose)

- Negatives and giant payments are **never dropped** — real money; deleting understates spending.
- Vendor names are **never merged** in the cleaning step.
- Agency/category meaning is **never renamed** — only trimmed and parsed.

The 🔴 Must rules are deterministic and run **once** at CSV → DuckDB load (~15 lines of SQL). Raw CSVs remain untouched source-of-truth.

---

## Important Product Rule: No Industry Labels

v1 will not generate industry descriptions.

Do not show:

* AI-generated industry
* Vendor category
* Sector classification
* "Boeing = aerospace/defense"
* "Microsoft = software"
* Any LLM-generated vendor label

Reason:

The source data does not contain industry descriptions. Adding them would introduce an unsupported interpretation layer.

v1 should focus on source-backed spending relationships only.

---

## Vendor Name Resolution

Do not permanently merge vendors.

Example:

```text
MICROSOFT CORP
MICROSOFT CORPORATION
MICROSOFT
```

These may be related, but the raw rows must remain unchanged.

Use query-time resolution:

```text
User asks: "How much did Microsoft receive?"

System responds:
"Did you mean:
1. MICROSOFT CORP
2. MICROSOFT CORPORATION
3. MICROSOFT
4. Search all Microsoft-like names"
```

If user selects "all Microsoft-like names," show a clear note:

```text
This total combines multiple vendor-name variants selected at query time. Raw source rows remain separate.
```

---

## Vector Search Scope

No vector search for agencies.

Agencies are only around 100 names, so fuzzy matching is enough.

Use vector search only if needed for vendor-name search.

v1 vendor search priority:

```text
1. Exact match
2. Case-insensitive match
3. Fuzzy match
4. Optional vector match for vendor names only
5. User confirmation before combining names
```

No destructive canonical merge.

No hidden aliasing.

---

## Graph Model

The v1 graph focuses on relationships, not everything.

Primary graph:

```text
Agency ── paid ──► Vendor
```

Edge meaning:

```text
Agency paid Vendor during a fiscal year.
```

Node types:

```text
Agency
Vendor
Fiscal Year
Payment Cluster / Raw Payment Group
```

Edge properties:

```text
total_amount
payment_count
fiscal_year
negative_payment_count
largest_single_payment
source_row_count
```

Recommended graph depth for v1:

```text
Depth 1:
Agency → Vendors

Depth 2:
Agency → Vendor → Payments / yearly breakdown

Depth 3:
Agency → Vendor → Payment rows / anomalies
```

Avoid deeper graph complexity in v1.

Do not add industry, lobbyist, geography, executives, parent companies, or external enrichment yet.

---

## Relation Graph UI Behavior

Use Relation Graph to show agency-vendor relationships.

### Hover behavior

On hover, show small details:

```text
Vendor: ABC SERVICES LLC
Agency: Department of X
FY2023 total: $1.2M
Payments: 42
Largest payment: $300K
```

### Click behavior

On click, open full detail panel:

```text
Agency
Vendor
FY2022 total
FY2023 total
Change label
Payment count
Negative/refund count
Largest payment
Raw rows table
Export CSV button
Quote card button
```

### Edge thickness

Edge thickness represents total payment amount.

### Edge color/state

Use visual states for:

```text
Normal
New in FY2023
Ended after FY2022
Contains refunds
Contains possible transfer
Large YoY change
```

---

## Year-over-Year Display Rules

Never show fake percentages for new or disappeared agencies/vendors.

Rules:

```text
If entity exists in FY2023 but not FY2022:
  Show "New in FY2023"
  Do not show percentage increase

If entity exists in FY2022 but not FY2023:
  Show "Ended after FY2022"
  Do not show -100%

If FY2022 amount is 0 or missing:
  Do not calculate percentage change

If both years exist:
  Show nominal dollar change and percentage change
```

Example:

```text
Good:
"New in FY2023 · $2.4M"

Bad:
"+∞%"
```

---

## Refund and Negative Payment Rules

Negative payments must remain in the dataset.

They are part of the source record.

Display rule:

```text
Total shown is net of refunds.
```

For outlier views, tag negative payments separately so they are not treated like suspicious positive spending spikes.

---

## Giant Payment Rules

Very large single payments should not be deleted.

Flag them as:

```text
Possible transfer or large pass-through payment
```

The app should say:

```text
This is a large single payment. Review the raw row before interpreting it as normal vendor spending.
```

---

## Causation Guard

The assistant must never invent reasons.

Allowed:

```text
"Spending increased from $4.2M to $7.8M."
"This vendor appears in FY2023 but not FY2022."
"The largest payment was $795M."
```

Not allowed:

```text
"Spending rose because the agency started a new program."
"The increase was caused by corruption."
"The payment was probably a contract renewal."
```

Unless the source data explicitly contains the reason, the assistant must say:

```text
The data shows what changed, but not why it changed.
```

---

## Citations and Trust

Every number must include source support.

Minimum citation format:

```text
Based on 42 payment rows · WA OFM FY2022–FY2023 · Click to view rows
```

Every chart, graph edge, and AI answer must allow drilldown to raw rows.

This is the trust spine of the product.

---

## Export Features

v1 export features:

```text
1. Export underlying rows as CSV
2. Export quote card
```

Quote card includes:

```text
Chart or graph snapshot
Metric
Fiscal year
Agency/vendor
Source note
Timestamp
```

Example:

```text
Vendor ABC SERVICES LLC received $4.8M from Agency X in FY2023.
Based on 63 payment rows from WA OFM FY2022–FY2023.
```

---

## Access Control and Cost Controls

v1 should be gated behind an access code.

Reason:

OpenAI Realtime voice on a public URL can create surprise costs.

Required controls:

```text
Access code required
Session limit
Voice duration limit
Rate limit per user/session
Daily OpenAI spend guard
Tool-call limit per session
Query logging
```

Recommended v1 defaults:

```text
Max voice session: 10 minutes
Max tool calls per session: 50
Max exports per session: 10
Max graph rows returned: 5,000
Max raw rows shown by default: 100
```

---

## Out-of-Scope for v1

Do not build these in v1:

```text
Industry descriptions
External company enrichment
Lobbying data
Contract document ingestion
Multi-state comparison
FY2024 data
Inflation-adjusted dollars
Permanent vendor canonicalization
Public unauthenticated access
Automated accusations or causation claims
```

---

## v1 Build Priority

### Priority 1 — Data foundation

* Clean CSV files
* Convert to Parquet
* Load into DuckDB
* Preserve raw rows
* Add row IDs
* Add fiscal year
* Add refund/negative tags
* Add agency roster status

### Priority 2 — Trustworthy query tools

* Top vendors
* Top agencies
* Agency-vendor totals
* Year-over-year changes
* New/ended entities
* Outlier payments
* Raw-row drilldown

### Priority 3 — Graph UI

* Agency → Vendor graph
* Hover summaries
* Click detail panel
* Year filter
* Amount filter
* Search vendor/agency
* Raw rows table

### Priority 4 — AI assistant

* Text query
* Tool-based answers
* Causation guard
* Citations
* Disambiguation prompts

### Priority 5 — Realtime voice

* OpenAI Realtime WebRTC
* Firebase token endpoint
* Voice consent
* Text fallback
* Session limits

### Priority 6 — Exports

* CSV export
* Quote card export

---

## Final v1 Principle

The app should help a journalist find leads, not make claims for them.

The product should say:

```text
Here is what changed.
Here are the source rows.
Here are the anomalies worth reviewing.
```

It should not say:

```text
Here is why it happened.
Here is who is guilty.
Here is the story.
```
