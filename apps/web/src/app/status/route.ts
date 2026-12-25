import { sql } from 'drizzle-orm';
import { database } from '@/server/db';

export const dynamic = 'force-dynamic';

/**
 * Whether messages are being read and answered, for the monitor. /healthz covers only this process.
 *
 * The worker runs both of these jobs every minute. `heartbeat` succeeds if the model answers, and
 * `reconcile` if Agentboxd does. Without the worker, neither does.
 */
export async function GET() {
  try {
    const { db } = await database();
    const { rows } = await db.execute<{ name: string }>(sql`
      select distinct name from pgboss.job
      where name in ('heartbeat', 'reconcile') and state = 'completed'
        and completed_on > now() - interval '5 minutes'`);
    const recent = new Set(rows.map(({ name }) => name));
    const status = {
      database: 'ok',
      model: recent.has('heartbeat') ? 'ok' : 'down',
      email: recent.has('reconcile') ? 'ok' : 'down',
    };
    return Response.json(status, { status: recent.size === 2 ? 200 : 503 });
  } catch (error) {
    console.error('status check failed:', error);
    return Response.json({ database: 'down' }, { status: 503 });
  }
}
