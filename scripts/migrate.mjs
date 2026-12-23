import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { Client } from "pg";

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first.");

const directory = new URL("../db/", import.meta.url);
const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
const migrations = await Promise.all(files.map(async (name) => {
  const file = await readFile(new URL(name, directory), "utf8");
  const sql = /^\s*BEGIN;([\s\S]+)COMMIT;\s*$/i.exec(file)?.[1];
  if (!sql?.trim()) throw new Error(`${name} must wrap its SQL in BEGIN; and COMMIT;.`);
  const checksum = createHash("sha256").update(file.replaceAll("\r\n", "\n")).digest("hex");
  return { name, sql, checksum };
}));

const connectionString = process.env.DATABASE_URL;
if (new URL(connectionString).hostname.includes("-pooler.")) {
  throw new Error("Set DATABASE_URL to a direct (unpooled) connection for migrations.");
}
const client = new Client({ connectionString, connectionTimeoutMillis: 10_000 });
await client.connect();
try {
  await client.query("SET lock_timeout = '10s'; SET statement_timeout = '90s'");
  // Hold the lock across the ledger read and each migration's transaction.
  await client.query("SELECT pg_advisory_lock(hashtext('prowler:migrations'))");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    checksum text NOT NULL
  )`);
  const { rows: applied } = await client.query('SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"');
  for (const [index, migration] of applied.entries()) {
    const expected = migrations[index];
    if (migration.name !== expected?.name || migration.checksum !== expected.checksum) {
      throw new Error(`Migration history differs at ${migration.name}. Restore the applied files and append a new migration.`);
    }
  }

  const pending = migrations.slice(applied.length);
  for (const { name, sql, checksum } of pending) {
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [name, checksum]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw new Error(`Migration failed: ${name}`, { cause: error });
    }
    console.log(`Applied ${name}`);
  }
  if (pending.length === 0) console.log("Database schema is up to date.");
} finally {
  await client.end();
}
