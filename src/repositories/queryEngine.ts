/**
 * QueryEngine — the seam that inverts the DuckDB dependency (DIP).
 *
 * This is the ONLY file that imports `@duckdb/node-api`. Services depend on the
 * `QueryEngine` interface, never the concrete client, so they unit-test with a
 * fake and a future engine (e.g. Cloud Run) swaps in without service changes.
 */

import { DuckDBInstance } from '@duckdb/node-api';
import type { DuckDBConnection } from '@duckdb/node-api';

export interface QueryEngine {
  /** Run a statement, ignoring any result rows (e.g. COPY). */
  exec(sql: string): Promise<void>;
  /** Run a query and return its rows as plain objects. */
  query<T = Record<string, unknown>>(sql: string): Promise<T[]>;
  /** Release the underlying connection. */
  close(): Promise<void>;
}

/** DuckDB-backed `QueryEngine`. Defaults to an in-memory instance (no .db file). */
export class DuckDBQueryEngine implements QueryEngine {
  private constructor(private readonly conn: DuckDBConnection) {}

  static async create(databasePath = ':memory:'): Promise<DuckDBQueryEngine> {
    const instance = await DuckDBInstance.create(databasePath);
    const conn = await instance.connect();
    return new DuckDBQueryEngine(conn);
  }

  async exec(sql: string): Promise<void> {
    await this.conn.run(sql);
  }

  async query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    const reader = await this.conn.runAndReadAll(sql);
    return reader.getRowObjects() as T[];
  }

  async close(): Promise<void> {
    this.conn.disconnectSync();
  }
}
