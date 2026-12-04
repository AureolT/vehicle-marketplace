import { crc32, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createZip } from './zip.js';

// Lecture du répertoire central, comme le ferait un outil de décompression.
function readZip(zip: Buffer) {
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  const count = zip.readUInt16LE(end + 10);
  let cursor = zip.readUInt32LE(end + 16);
  const files: Record<string, Buffer> = {};
  for (let index = 0; index < count; index++) {
    expect(zip.readUInt32LE(cursor)).toBe(0x02014b50);
    const method = zip.readUInt16LE(cursor + 10);
    const crc = zip.readUInt32LE(cursor + 16);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const start = localOffset + 30 + localNameLength;
    const body = zip.subarray(start, start + compressedSize);
    const data = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    expect(crc32(data)).toBe(crc);
    files[name] = data;
    cursor += 46 + nameLength;
  }
  return files;
}

describe('createZip', () => {
  it('produit une archive lisible, noms accentués compris', () => {
    const json = Buffer.from(JSON.stringify({ prénom: 'Aïcha' }).repeat(50));
    const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const zip = createZip([
      { name: 'données.json', data: json },
      { name: 'fichiers/pièce-recto.jpg', data: photo },
      { name: 'vide.txt', data: Buffer.alloc(0) },
    ]);
    const files = readZip(zip);
    expect(Object.keys(files)).toEqual(['données.json', 'fichiers/pièce-recto.jpg', 'vide.txt']);
    expect(files['données.json']!.equals(json)).toBe(true);
    expect(files['fichiers/pièce-recto.jpg']!.equals(photo)).toBe(true);
    expect(files['vide.txt']!.length).toBe(0);
    expect(zip.length).toBeLessThan(json.length);
  });

  it('refuse deux fichiers du même nom', () => {
    const data = Buffer.from('a');
    expect(() =>
      createZip([
        { name: 'a.txt', data },
        { name: 'a.txt', data },
      ]),
    ).toThrow(/double/);
  });
});
