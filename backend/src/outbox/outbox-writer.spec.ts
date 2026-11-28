import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeOutboxMessage } from './outbox-writer.js';

describe('writeOutboxMessage', () => {
  it('écrit chaque message dans un fichier JSON lisible par les tests du navigateur', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'boite-'));
    try {
      await writeOutboxMessage(join(directory, 'messages'), {
        channel: 'email',
        to: 'aicha@example.com',
        subject: 'Votre code',
        text: 'Votre code est 482915.',
      });
      const files = await readdir(join(directory, 'messages'));
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/\.json$/);
      const message = JSON.parse(
        await readFile(join(directory, 'messages', files[0] as string), 'utf8'),
      );
      expect(message).toMatchObject({
        channel: 'email',
        to: 'aicha@example.com',
        text: 'Votre code est 482915.',
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
