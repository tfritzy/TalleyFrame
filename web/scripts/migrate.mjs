import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("select pg_advisory_lock(7212024)");
  const started = Date.now();
  await migrate(drizzle(client), { migrationsFolder: path.join(here, "..", "drizzle") });
  const { rows } = await client.query("select count(*)::int as n from drizzle.__drizzle_migrations");
  console.log(`Database schema is current (${rows[0].n} migrations applied, ${Date.now() - started} ms)`);
} finally {
  await client.query("select pg_advisory_unlock(7212024)").catch(() => undefined);
  await client.end();
}
