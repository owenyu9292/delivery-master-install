import {
  CapacitorSQLite,
  SQLiteConnection,
  type ISQLiteDBConnection,
} from "@capacitor-community/sqlite";
import type { SqliteDriver, SqliteRow, SqliteValue } from "./sqliteDriver";

export interface CapacitorSqliteDriverOptions {
  database?: string;
  version?: number;
  connection?: Pick<SQLiteConnection, "isConnection" | "retrieveConnection" | "createConnection" | "closeConnection">;
}

export class CapacitorSqliteDriver implements SqliteDriver {
  private readonly database: string;
  private readonly version: number;
  private readonly connection: NonNullable<CapacitorSqliteDriverOptions["connection"]>;
  private db: ISQLiteDBConnection | null = null;
  private opening: Promise<void> | null = null;

  constructor(options: CapacitorSqliteDriverOptions = {}) {
    this.database = options.database ?? "delivery-master";
    this.version = options.version ?? 1;
    this.connection = options.connection ?? new SQLiteConnection(CapacitorSQLite);
  }

  open(): Promise<void> {
    if (this.db) return Promise.resolve();
    if (!this.opening) {
      this.opening = this.openConnection().finally(() => { this.opening = null; });
    }
    return this.opening;
  }

  private async openConnection(): Promise<void> {
    const existing = await this.connection.isConnection(this.database, false);
    const db = existing.result
      ? await this.connection.retrieveConnection(this.database, false)
      : await this.connection.createConnection(
          this.database,
          false,
          "no-encryption",
          this.version,
          false,
        );
    const openState = await db.isDBOpen();
    if (!openState.result) {
      await db.open();
    }
    this.db = db;
  }

  async beginTransaction(): Promise<void> {
    await this.requireDb().beginTransaction();
  }

  async commitTransaction(): Promise<void> {
    await this.requireDb().commitTransaction();
  }

  async rollbackTransaction(): Promise<void> {
    await this.requireDb().rollbackTransaction();
  }

  async query(statement: string, values: SqliteValue[] = []): Promise<SqliteRow[]> {
    const db = this.requireDb();
    const result = await db.query(statement, values);
    return (result.values ?? []) as SqliteRow[];
  }

  async run(statement: string, values: SqliteValue[] = [], transaction = true): Promise<void> {
    const db = this.requireDb();
    await db.run(statement, values, transaction, "no");
  }

  async execute(statements: string): Promise<void> {
    const db = this.requireDb();
    await db.execute(statements, true);
  }

  async close(): Promise<void> {
    if (!this.db) return;
    await this.db.close();
    await this.connection.closeConnection(this.database, false);
    this.db = null;
  }

  private requireDb(): ISQLiteDBConnection {
    if (!this.db) throw new Error("SQLite driver is not open.");
    return this.db;
  }
}
