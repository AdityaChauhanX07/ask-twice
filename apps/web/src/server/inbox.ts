import { randomInt } from 'node:crypto';
import { Agentboxd, AgentboxdError } from 'agentboxd';
import { env } from './env';

/**
 * Creates the address a family forwards messages to, such as sunita-482@homingbox.net. Returns null
 * when our Agentboxd plan has no inboxes left.
 */
export async function createInbox(familyId: string, familyName: string) {
  const agentboxd = new Agentboxd({ apiKey: env().AGENTBOXD_API_KEY });
  // A name written in Devanagari leaves nothing here.
  const slug =
    familyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'family';

  for (let attempt = 1; ; attempt++) {
    try {
      return await agentboxd.inboxes.create({
        client_id: familyId,
        username: `${slug}-${randomInt(100, 1000)}`,
        display_name: 'Ask Twice',
      });
    } catch (error) {
      const code = error instanceof AgentboxdError && error.code;
      if (code === 'plan_limit_inboxes') return null;
      if (code !== 'address_taken' || attempt === 5) throw error;
    }
  }
}
