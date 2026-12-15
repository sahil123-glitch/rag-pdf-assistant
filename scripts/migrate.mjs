// Applies db/schema.sql. Runs before `next build` so every deploy has an up-to-date schema.
import fs from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.warn('[migrate] DATABASE_URL not set; skipping migration');
  process.exit(0);
}

const sql = fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query(sql);
  console.log('[migrate] schema is up to date');
} catch (err) {
  console.error('[migrate] failed:', err.message);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}
