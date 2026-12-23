import type { Db } from '@ask-twice/db';
import type { PgBoss } from 'pg-boss';
import type { Logger } from 'pino';
import type { Mail } from './mail.ts';
import type { Model } from './model.ts';
import type { readImage } from './ocr.ts';

export type Deps = {
  db: Db;
  boss: PgBoss;
  mail: Mail;
  model: Model;
  readImage: typeof readImage;
  log: Logger;
  dataKey: Buffer;
  /** Where the web app is served, for the links we email. */
  appUrl: string;
};
