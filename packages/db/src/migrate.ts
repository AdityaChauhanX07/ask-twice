import { setUpDatabase } from './setup.ts';

const { DATABASE_OWNER_URL, DATABASE_URL } = process.env;
if (!DATABASE_OWNER_URL || !DATABASE_URL) {
  throw new Error('Set DATABASE_OWNER_URL and DATABASE_URL');
}
await setUpDatabase(DATABASE_OWNER_URL, DATABASE_URL);
