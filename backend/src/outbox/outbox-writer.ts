import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface OutboxMessage {
  channel: 'sms' | 'email';
  to: string;
  subject?: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
}

// Réservé aux tests de bout en bout (NODE_ENV=test) : le navigateur de test lit les codes dans ce dossier.
// Écriture atomique (fichier temporaire puis renommage) pour ne jamais lire un message à moitié écrit.
export async function writeOutboxMessage(directory: string, message: OutboxMessage): Promise<void> {
  await mkdir(directory, { recursive: true });
  const name = `${Date.now()}-${randomUUID()}`;
  const temporary = join(directory, `${name}.tmp`);
  await writeFile(temporary, JSON.stringify({ ...message, sentAt: new Date().toISOString() }));
  await rename(temporary, join(directory, `${name}.json`));
}
