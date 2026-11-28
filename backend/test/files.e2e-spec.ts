import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { FileStorage } from '../src/files/file-storage.js';
import { FILE_POLICY } from '../src/files/files.schemas.js';
import { MemoryFileStorage } from '../src/files/memory-file-storage.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 1)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1024, 32)]);

describe('Fichiers privés (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let storage: MemoryFileStorage;
  const http = () => request(app.getHttpServer());

  const upload = (cookie: string, purpose: string, content: Buffer, filename = 'piece.jpg') =>
    http()
      .post('/api/v1/files')
      .set('Cookie', cookie)
      .field('purpose', purpose)
      .attach('file', content, filename);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    prisma = app.get(PrismaService);
    storage = app.get(FileStorage) as MemoryFileStorage;
  });

  beforeEach(async () => {
    await resetState(app);
    storage.objects.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('exige une session', async () => {
    await http()
      .post('/api/v1/files')
      .field('purpose', 'SELFIE')
      .attach('file', JPEG, 'a.jpg')
      .expect(401);
  });

  it('enregistre une photo en privé, sans nom de fichier d’origine', async () => {
    const { user, cookie } = await createUser(app);
    const res = await upload(cookie, 'IDENTITY_DOCUMENT', JPEG, 'Carte identité Aïcha.jpg').expect(
      201,
    );
    expect(res.body).toMatchObject({
      purpose: 'IDENTITY_DOCUMENT',
      contentType: 'image/jpeg',
      size: JPEG.length,
    });

    const stored = await prisma.storedFile.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.storageKey).toMatch(new RegExp(`^private/${user.id}/[0-9a-f-]{36}$`));
    expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(storage.objects.get(stored.storageKey)?.body.equals(JPEG)).toBe(true);
    expect(await prisma.auditEvent.count({ where: { action: 'file.uploaded' } })).toBe(1);
  });

  it('accepte un PDF pour une pièce, mais pas pour un selfie', async () => {
    const { cookie } = await createUser(app);
    const pdf = await upload(cookie, 'AGENCY_DOCUMENT', PDF, 'rccm.pdf').expect(201);
    expect(pdf.body.contentType).toBe('application/pdf');
    const selfie = await upload(cookie, 'SELFIE', PDF, 'selfie.pdf').expect(400);
    expect(selfie.body.message).toBe('file: une photo (JPEG, PNG ou WebP) est attendue');
  });

  it('refuse un fichier renommé dont le contenu n’est pas une image ni un PDF', async () => {
    const { cookie } = await createUser(app);
    const res = await upload(
      cookie,
      'SELFIE',
      Buffer.from('MZ faux exécutable'),
      'photo.jpg',
    ).expect(400);
    expect(res.body.message).toBe('file: formats acceptés : JPEG, PNG, WebP ou PDF');
    expect(storage.objects.size).toBe(0);
  });

  it('refuse un fichier de plus de 8 Mo', async () => {
    const { cookie } = await createUser(app);
    const big = Buffer.concat([JPEG, Buffer.alloc(FILE_POLICY.maxBytes)]);
    await upload(cookie, 'IDENTITY_DOCUMENT', big).expect(413);
    expect(storage.objects.size).toBe(0);
  });

  it('refuse un usage inconnu ou un fichier manquant', async () => {
    const { cookie } = await createUser(app);
    await upload(cookie, 'AUTRE', JPEG).expect(400);
    const missing = await http()
      .post('/api/v1/files')
      .set('Cookie', cookie)
      .field('purpose', 'SELFIE')
      .expect(400);
    expect(missing.body.message).toBe('file: fichier manquant');
  });

  it('donne un lien de lecture temporaire au seul propriétaire', async () => {
    const owner = await createUser(app);
    const other = await createUser(app);
    const { body } = await upload(owner.cookie, 'DRIVER_LICENSE', JPEG).expect(201);

    const res = await http()
      .get(`/api/v1/files/${body.id}`)
      .set('Cookie', owner.cookie)
      .expect(200);
    expect(res.body.url).toMatch(/^memory:\/\/private\//);
    const ttl = new Date(res.body.urlExpiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(4 * 60 * 1000);
    expect(ttl).toBeLessThanOrEqual(5 * 60 * 1000);

    await http().get(`/api/v1/files/${body.id}`).set('Cookie', other.cookie).expect(404);
  });

  it('limite le nombre d’envois par heure et par compte', async () => {
    const { cookie } = await createUser(app);
    for (let i = 0; i < FILE_POLICY.maxUploadsPerHour; i++) {
      await upload(cookie, 'SELFIE', JPEG).expect(201);
    }
    await upload(cookie, 'SELFIE', JPEG).expect(429);
  });
});
