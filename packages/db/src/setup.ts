import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { PgBoss } from 'pg-boss';
import { queues } from './jobs.ts';

const packageFile = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/**
 * Brings a database up to date: tables, the pg-boss schema and its queues, and the restricted
 * role the app connects as. `ownerUrl` needs CREATEROLE; `appUrl` supplies the role's password.
 */
export async function setUpDatabase(ownerUrl: string, appUrl: string) {
  const owner = new pg.Client(ownerUrl);
  await owner.connect();
  try {
    await migrate(drizzle(owner), { migrationsFolder: packageFile('migrations') });

    const boss = new PgBoss({ connectionString: ownerUrl, supervise: false, schedule: false });
    await boss.start();
    for (const [name, { policy, ...options }] of Object.entries(queues)) {
      await boss.createQueue(name, { policy, ...options });
      // createQueue leaves an existing queue as it is.
      await boss.updateQueue(name, options);
    }
    await boss.stop({ graceful: false });

    const { username, password } = new URL(appUrl);
    if (username !== 'asktwice_app') throw new Error('DATABASE_URL must use the asktwice_app role');
    const exists = await owner.query('select from pg_roles where rolname = $1', [username]);
    await owner.query(
      `${exists.rowCount ? 'alter' : 'create'} role asktwice_app login password ${owner.escapeLiteral(decodeURIComponent(password))}`,
    );
    await owner.query(await readFile(packageFile('grants.sql'), 'utf8'));
  } finally {
    await owner.end();
  }
}
