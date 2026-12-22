import { readdir, readFile } from "node:fs/promises";
import { Client } from "pg";

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first.");

const directory = new URL("../db/", import.meta.url);
const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  for (const file of files) {
    await client.query(await readFile(new URL(file, directory), "utf8"));
  }
} finally {
  await client.end();
}
