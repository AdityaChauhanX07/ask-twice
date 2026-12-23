import { sql } from 'drizzle-orm';
import { database } from '@/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { db } = await database();
    await db.execute(sql`select 1`);
    return Response.json({ database: 'ok' });
  } catch (error) {
    console.error('health check failed:', error);
    return Response.json({ database: 'down' }, { status: 503 });
  }
}
