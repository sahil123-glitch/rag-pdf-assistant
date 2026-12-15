// Local Postgres + pgvector without installing anything: PGlite (Postgres compiled to WASM)
// exposed over the normal Postgres wire protocol on port 5433. Data persists in ./.pglite.
import { PGlite } from '@electric-sql/pglite';
import { vector } from '@electric-sql/pglite-pgvector';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const port = Number(process.env.DEV_DB_PORT ?? 5433);
const dataDir = process.env.DEV_DB_DIR ?? './.pglite';
const db = await PGlite.create({ dataDir: dataDir === 'memory' ? undefined : dataDir, extensions: { vector } });
const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 10 });
await server.start();
console.log(`[dev-db] Postgres (PGlite + pgvector) on postgres://postgres@127.0.0.1:${port}/postgres`);

const stop = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
