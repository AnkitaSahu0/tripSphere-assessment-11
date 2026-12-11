import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const dataDir = resolve(process.cwd(), '.local-db');
const db = new PGlite(dataDir);

try {
  await db.waitReady;
  const result = await db.query("SELECT to_regclass('public.properties') AS properties");
  if (!result.rows[0].properties) {
    const schema = await readFile(resolve(process.cwd(), 'infra/postgres/init.sql'), 'utf8');
    await db.exec(schema.replace(/^CREATE EXTENSION IF NOT EXISTS pgcrypto;\s*/m, ''));
    console.log('Initialized persistent local PostgreSQL-compatible data and sample properties.');
  } else {
    console.log('Using existing local database data.');
  }
} finally {
  await db.close();
}
