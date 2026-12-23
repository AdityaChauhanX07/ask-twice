import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url(),
  AGENTBOXD_WEBHOOK_SECRET: z.string().min(1),
});

/** Read on first use rather than at import, because `next build` runs without any of these set. */
export const env = () => schema.parse(process.env);
