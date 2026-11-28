import { detectContentType } from './file-type.js';

const bytes = (...values: number[]) => Buffer.concat([Buffer.from(values), Buffer.alloc(16)]);

describe('detectContentType', () => {
  it.each([
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)],
    ['image/webp', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])],
    ['application/pdf', Buffer.from('%PDF-1.7\n')],
  ])('reconnaît %s à son contenu', (type, buffer) => {
    expect(detectContentType(buffer)).toBe(type);
  });

  it('refuse un fichier dont le contenu ne correspond à aucun format accepté', () => {
    expect(detectContentType(Buffer.from('MZ exécutable renommé en photo.jpg'))).toBeNull();
    expect(detectContentType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectContentType(Buffer.alloc(0))).toBeNull();
  });
});
