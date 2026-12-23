import { bareAddress } from '@ask-twice/core';
import { type Agentboxd, AgentboxdError, type Message, type Page } from 'agentboxd';

export type InboundMessage = Pick<
  Message,
  | 'id'
  | 'inbox_id'
  | 'thread_id'
  | 'from'
  | 'text'
  | 'extracted_text'
  | 'labels'
  | 'attachments'
  | 'created_at'
  | 'received_at'
  | 'auto_reply'
  | 'screening'
>;

type Reply = {
  inboxId: string;
  messageId: string;
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
};

export type Mail = {
  read(messageId: string): Promise<InboundMessage>;
  inbound(cursor?: string): Promise<Page<Pick<Message, 'id' | 'inbox_id' | 'created_at'>>>;
  /** Returns the id of the message that went out. */
  reply(reply: Reply): Promise<string>;
};

// Forwarded scams are exactly what Agentboxd's screening holds back, and its check can take a
// minute we don't have. Needs a key with messages:release.
const evenIfHeld = { include_unscreened: true, include_held: true };

export function agentboxdMail(client: Agentboxd): Mail {
  return {
    read: (messageId) => client.messages.get(messageId, evenIfHeld),

    inbound: (cursor) => client.messages.listAll({ direction: 'inbound', limit: 100, cursor }),

    async reply({ inboxId, messageId, to, subject, text, idempotencyKey }) {
      // Agentboxd answers to Reply-To, which whoever wrote the message controls. Only stay in the
      // thread when that is the address we mean to write to.
      const original = await client.messages.get(messageId, evenIfHeld);
      if (bareAddress(original.reply_to ?? original.from) === to) {
        try {
          const reply = await client.messages.reply(
            inboxId,
            messageId,
            { text },
            { idempotencyKey },
          );
          return reply.id;
        } catch (error) {
          // Held mail can't be replied to, but the parent still has to hear from us.
          if (!(error instanceof AgentboxdError && error.code === 'message_withheld')) throw error;
        }
      }
      const fresh = await client.messages.send(
        inboxId,
        { to, subject, text },
        { idempotencyKey: `${idempotencyKey}:new-thread` },
      );
      return fresh.id;
    },
  };
}
