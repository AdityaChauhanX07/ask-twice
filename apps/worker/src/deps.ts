import type { Db } from '@ask-twice/db';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import type { Mail } from './mail.ts';

export type Deps = { db: Db; boss: PgBoss; mail: Mail; log: Logger; dataKey: Buffer };
