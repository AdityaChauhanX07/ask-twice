import { encryptionKey } from '@ask-twice/db';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url(),
  DATA_ENCRYPTION_KEY: z.string().transform(encryptionKey),
  SSOJET_DOMAIN: z.string().min(1),
  SSOJET_CLIENT_ID: z.string().min(1),
  SSOJET_CLIENT_SECRET: z.string().min(1),
  AGENTBOXD_API_KEY: z.string().min(1),
  AGENTBOXD_WEBHOOK_SECRET: z.string().min(1),
});

/** Read on first use rather than at import, because `next build` runs without any of these set. */
export const env = () => schema.parse(process.env);
