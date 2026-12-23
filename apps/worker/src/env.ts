import { encryptionKey } from '@ask-twice/db';
import { z } from 'zod';

export const env = z
  .object({
    DATABASE_URL: z.url(),
    DATA_ENCRYPTION_KEY: z.string().transform(encryptionKey),
    AGENTBOXD_API_KEY: z.string().min(1),
    MODEL_URL: z.url(),
    APP_BASE_URL: z.url(),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  })
  .parse(process.env);
