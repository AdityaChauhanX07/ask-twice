import { bareAddress } from '@ask-twice/core';
import {
  type Agentboxd,
  AgentboxdError,
  DEFAULT_BASE_URL,
  type Message,
  type Page,
} from 'agentboxd';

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
  | 'withheld'
>;

type Email = {
  inboxId: string;
  to: string;
  subject: string;
  text: string;
  idempotencyKey: string;
};

export type Mail = {
  read(messageId: string): Promise<InboundMessage>;
  inbound(cursor?: string): Promise<Page<Pick<Message, 'id' | 'inbox_id' | 'created_at'>>>;
  attachment(attachmentId: string): Promise<Buffer>;
  /** Sends in a new thread. Like `reply`, returns the id of the message that went out. */
  send(email: Email): Promise<string>;
  reply(email: Email & { messageId: string }): Promise<string>;
  deleteInbox(inboxId: string): Promise<void>;
};

// Agentboxd's workspace setting "Agents get only screened mail" has to be off: forwarded scams are
// exactly what it holds back. With it on, held mail arrives without its text and can't be replied to.
export function agentboxdMail(client: Agentboxd, apiKey: string): Mail {
  async function send({ inboxId, to, subject, text, idempotencyKey }: Email) {
    const sent = await client.messages.send(inboxId, { to, subject, text }, { idempotencyKey });
    return sent.id;
  }

  return {
    read: (messageId) => client.messages.get(messageId),

    inbound: (cursor) => client.messages.listAll({ direction: 'inbound', limit: 100, cursor }),

    // The SDK parses every response as JSON, so it can't download files.
    async attachment(attachmentId) {
      const res = await fetch(`${DEFAULT_BASE_URL}/v1/attachments/${attachmentId}`, {
        headers: { authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`attachment ${attachmentId}: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },

    send,

    async reply({ messageId, ...email }) {
      const { inboxId, to, text, idempotencyKey } = email;
      // Agentboxd answers to Reply-To, which whoever wrote the message controls. Only stay in the
      // thread when that is the address we mean to write to.
      const original = await client.messages.get(messageId).catch(ignoreDeleted);
      if (
        original &&
        !original.withheld &&
        bareAddress(original.reply_to ?? original.from) === to
      ) {
        const reply = await client.messages.reply(inboxId, messageId, { text }, { idempotencyKey });
        return reply.id;
      }
      return send({ ...email, idempotencyKey: `${idempotencyKey}:new-thread` });
    },

    async deleteInbox(inboxId) {
      await client.inboxes.delete(inboxId).catch(ignoreDeleted);
    },
  };
}

// For messages, that is a guardian settling a case after Agentboxd deleted the mail that opened it.
function ignoreDeleted(err: unknown) {
  if (err instanceof AgentboxdError && err.status === 404) return null;
  throw err;
}
