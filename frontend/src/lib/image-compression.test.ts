import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImage, compressListingPhoto, createThumbnail } from './image-compression';

const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'avant.jpg', {
  type: 'image/jpeg',
});

describe('réduction des photos dans le navigateur', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ne produit pas de miniature pour un document qui n’est pas une photo', async () => {
    const pdf = new File(['%PDF-1.7'], 'carte-grise.pdf', { type: 'application/pdf' });
    expect(await createThumbnail(pdf)).toBeNull();
    expect(await compressImage(pdf)).toBe(pdf);
  });

  it('envoie la photo sans miniature quand le navigateur ne sait pas la réduire', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    expect(await createThumbnail(photo)).toBeNull();
    expect(await compressImage(photo)).toBe(photo);
  });

  it('crée une miniature JPEG de 480 pixels au plus', async () => {
    const drawImage = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
    );
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toBlob: (resolve: (blob: Blob) => void, type: string) =>
        resolve(new Blob([new Uint8Array(20_000)], { type })),
    };
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) =>
      tag === 'canvas' ? (canvas as unknown as HTMLCanvasElement) : create(tag),
    );

    const thumbnail = await createThumbnail(photo);
    expect(thumbnail).toMatchObject({ name: 'avant-miniature.jpg', type: 'image/jpeg' });
    expect([canvas.width, canvas.height]).toEqual([480, 360]);
    vi.restoreAllMocks();
  });

  it('réduit une photo d’annonce à 960 pixels, une autre photo à 2000', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
    );
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }),
      toBlob: (resolve: (blob: Blob) => void, type: string, quality: number) =>
        resolve(new Blob([new Uint8Array(Math.round(quality * 100))], { type })),
    };
    const create = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) =>
      tag === 'canvas' ? (canvas as unknown as HTMLCanvasElement) : create(tag),
    );
    const large = new File([new Uint8Array(500_000)], 'avant.png', { type: 'image/png' });

    expect(await compressListingPhoto(large)).toMatchObject({ name: 'avant.jpg', size: 75 });
    expect([canvas.width, canvas.height]).toEqual([960, 720]);
    expect(await compressImage(large)).toMatchObject({ size: 85 });
    expect([canvas.width, canvas.height]).toEqual([2000, 1500]);
    vi.restoreAllMocks();
  });
});
