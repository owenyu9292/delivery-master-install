import assert from "node:assert/strict";
import type { ISQLiteDBConnection } from "@capacitor-community/sqlite";
import { CapacitorSqliteDriver } from "../src/storage/capacitorSqliteDriver";
import { SqliteDayStore } from "../src/storage/sqliteDayStore";
import { sampleDayRecord } from "../test/fixtures/sample-day-record";

for (const stage of ["isConnection", "retrieve", "create", "isOpen", "open", "schema"]) {
  let failed = false, registered = stage === "retrieve", opened = false, createCalls = 0, schemaCalls = 0;
  const original = JSON.stringify(sampleDayRecord);
  const failOnce = (step: string) => {
    if (stage === step && !failed) { failed = true; throw new Error("transient " + step); }
  };
  const db = {
    async isDBOpen() { failOnce("isOpen"); return { result: opened }; },
    async open() { failOnce("open"); opened = true; },
    async close() { opened = false; },
    async execute(sql: string) {
      assert(opened); assert(sql.startsWith("CREATE TABLE IF NOT EXISTS"));
      schemaCalls++; failOnce("schema"); return { changes: { changes: 0 } };
    },
    async query() { assert(opened); return { values: [{ date: sampleDayRecord.date, record_json: original }] }; },
  } as unknown as ISQLiteDBConnection;
  const driver = new CapacitorSqliteDriver({ connection: {
    async isConnection() { failOnce("isConnection"); return { result: registered }; },
    async retrieveConnection() { failOnce("retrieve"); return db; },
    async createConnection() { createCalls++; failOnce("create"); registered = true; return db; },
    async closeConnection() { registered = false; },
  } });
  const store = new SqliteDayStore({ driver });
  const rejected = await Promise.allSettled(Array.from({length:20}, () => store.getDay(sampleDayRecord.date)));
  assert(rejected.every(result => result.status === "rejected"), stage + " must not report a false successful read");
  const recovered = await Promise.all(Array.from({length:20}, () => store.getDay(sampleDayRecord.date)));
  recovered.forEach(record => assert.equal(JSON.stringify(record), original));
  assert.equal(createCalls, stage === "retrieve" ? 0 : stage === "create" ? 2 : 1);
  assert.equal(schemaCalls, stage === "schema" ? 2 : 1, "concurrent retry must initialize once");
  await driver.close();
  await Promise.all(Array.from({length:20}, () => driver.open()));
  assert.equal(JSON.stringify(await store.getDay(sampleDayRecord.date)), original);
  await driver.close();
}
console.log("SQLite initialization recovery: 6 failure stages, 20 concurrent failures/retries/reopens each, existing record unchanged");
