import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import fs from 'node:fs';

// Real Postgres (PGlite) with pgvector, in memory, on a free port, schema applied.
export default async function setup() {
  const db = await PGlite.create({ extensions: { vector } });
  await db.exec(fs.readFileSync('db/schema.sql', 'utf8'));
  const server = new PGLiteSocketServer({ db, port: 5544, host: '127.0.0.1', maxConnections: 10 });
  await server.start();
  process.env.DATABASE_URL = 'postgres://postgres@127.0.0.1:5544/postgres';
  process.env.AI_PROVIDER = 'mock';
  return async () => {
    await server.stop();
    await db.close();
  };
}
