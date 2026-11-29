import { FileStorage } from './file-storage.js';

// Réservé aux tests (NODE_ENV=test) : aucun service de stockage n'est nécessaire.
export class MemoryFileStorage extends FileStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    this.objects.set(key, { body, contentType });
  }

  async get(key: string): Promise<{ body: Buffer; contentType: string } | null> {
    return this.objects.get(key) ?? null;
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string> {
    return `memory://${key}?expires=${expiresInSeconds}`;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
}
