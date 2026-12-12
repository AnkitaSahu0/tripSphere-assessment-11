import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pool } from './db';
import { bootstrapAdmin } from './auth';

let bootstrap: Promise<void> | undefined;

/** Initialize a new hosted database once, even when several Vercel instances
 * receive their first request at the same time. The lock and marker live in
 * Postgres, so they also protect against cold starts across instances. */
export function ensureHostedDatabase(): Promise<void> {
  if (!bootstrap) {
    bootstrap = (async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(739182104)');
        await client.query('CREATE TABLE IF NOT EXISTS _tripsphere_bootstrap (id integer PRIMARY KEY CHECK (id = 1), initialized_at timestamptz NOT NULL DEFAULT now())');
        const done = await client.query('SELECT 1 FROM _tripsphere_bootstrap WHERE id = 1');
        if (done.rowCount === 0) {
          const schemaPath = resolve(process.cwd(), 'db/init.sql');
          const schema = readFileSync(schemaPath, 'utf8');
          await client.query(schema);
          await client.query('INSERT INTO _tripsphere_bootstrap (id) VALUES (1)');
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      await bootstrapAdmin();
    })().catch(error => {
      bootstrap = undefined;
      throw error;
    });
  }
  return bootstrap;
}
