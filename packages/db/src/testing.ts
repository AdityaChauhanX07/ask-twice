import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { connect } from './client.ts';
import { setUpDatabase } from './setup.ts';

const ownerUrl =
  process.env.TEST_DATABASE_URL ?? 'postgresql://asktwice:asktwice@localhost:5432/asktwice';

/** A migrated throwaway database, connected to as the app's restricted role. */
export async function testDatabase() {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const admin = new pg.Client(ownerUrl);
  await admin.connect();
  await admin.query(`create database ${name}`);

  const owner = new URL(ownerUrl);
  owner.pathname = name;
  const app = new URL(owner);
  app.username = 'asktwice_app';
  app.password = 'asktwice_app';
  // Roles belong to the whole server, so test files running in parallel take turns.
  await admin.query("select pg_advisory_lock(hashtext('asktwice_app'))");
  await setUpDatabase(owner.href, app.href);
  await admin.query("select pg_advisory_unlock(hashtext('asktwice_app'))");

  const { db, close } = connect(app.href, (error) => {
    throw error;
  });
  return {
    db,
    url: app.href,
    /** Runs a query with rights the app doesn't have. */
    async asOwner(query: string, values?: unknown[]) {
      const client = new pg.Client(owner.href);
      await client.connect();
      await client.query(query, values);
      await client.end();
    },
    async drop() {
      await close();
      await admin.query(`drop database ${name}`);
      await admin.end();
    },
  };
}
