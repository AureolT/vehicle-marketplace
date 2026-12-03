import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { OUTBOX_DIR } from './env.ts';

interface StoredMessage {
  channel: 'sms' | 'email';
  to: string;
  subject?: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
  sentAt: string;
}

export async function messagesFor(to: string): Promise<StoredMessage[]> {
  if (!existsSync(OUTBOX_DIR)) return [];
  const files = (await readdir(OUTBOX_DIR)).filter((file) => file.endsWith('.json')).sort();
  const messages = await Promise.all(
    files.map(
      async (file) => JSON.parse(await readFile(join(OUTBOX_DIR, file), 'utf8')) as StoredMessage,
    ),
  );
  return messages.filter((message) => message.to === to);
}

export async function waitForCode(
  to: string,
  sentAfter: Date,
  timeoutMs = 15_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const code = (await messagesFor(to))
      .filter((message) => new Date(message.sentAt) >= sentAfter)
      .map((message) => message.text.match(/\b(\d{6})\b/)?.[1])
      .filter(Boolean)
      .at(-1);
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Aucun code reçu pour ${to}`);
}

export async function lastMessageTo(to: string): Promise<StoredMessage | undefined> {
  return (await messagesFor(to)).at(-1);
}

export async function waitForMessage(
  to: string,
  pattern: RegExp,
  timeoutMs = 15_000,
): Promise<StoredMessage> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = (await messagesFor(to)).find((message) => pattern.test(message.text));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Aucun message ${pattern} reçu pour ${to}`);
}
