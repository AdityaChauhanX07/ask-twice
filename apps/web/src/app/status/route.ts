import { sql } from 'drizzle-orm';
import { database } from '@/server/db';

export const dynamic = 'force-dynamic';

/**
 * Whether messages are being read, answered and later deleted, for the monitor. /healthz covers only
 * this process.
 *
 * The worker runs `heartbeat` and `reconcile` every minute. The first succeeds if the model answers,
 * and the second if Agentboxd does. `purge` runs every hour and when the worker starts.
 */
export async function GET() {
  try {
    const { db } = await database();
    const { rows } = await db.execute<{ name: string }>(sql`
      select distinct name from pgboss.job
      where state = 'completed' and (
        (name in ('heartbeat', 'reconcile') and completed_on > now() - interval '5 minutes')
        or (name = 'purge' and completed_on > now() - interval '2 hours'))`);
    const recent = new Set(rows.map(({ name }) => name));
    const status = {
      database: 'ok',
      model: recent.has('heartbeat') ? 'ok' : 'down',
      email: recent.has('reconcile') ? 'ok' : 'down',
      deletion: recent.has('purge') ? 'ok' : 'late',
    };
    return Response.json(status, { status: recent.size === 3 ? 200 : 503 });
  } catch (error) {
    console.error('status check failed:', error);
    return Response.json({ database: 'down' }, { status: 503 });
  }
}
