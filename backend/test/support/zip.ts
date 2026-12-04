import { inflateRawSync } from 'node:zlib';

// Lecture d'une archive ZIP produite par createZip (répertoire central, sans ZIP64).
export function readZip(zip: Buffer): Record<string, Buffer> {
  const end = zip.length - 22;
  if (zip.readUInt32LE(end) !== 0x06054b50) throw new Error('Archive ZIP illisible');
  const count = zip.readUInt16LE(end + 10);
  let cursor = zip.readUInt32LE(end + 16);
  const files: Record<string, Buffer> = {};
  for (let index = 0; index < count; index++) {
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    const start = localOffset + 30 + zip.readUInt16LE(localOffset + 26);
    const body = zip.subarray(start, start + compressedSize);
    files[name] = method === 8 ? inflateRawSync(body) : Buffer.from(body);
    cursor += 46 + nameLength;
  }
  return files;
}
