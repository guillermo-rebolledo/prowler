import { readFile } from "node:fs/promises";
import { Client } from "pg";

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first.");

const sql = await readFile(new URL("../db/001-initial.sql", import.meta.url), "utf8");
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(sql);
} finally {
  await client.end();
}
