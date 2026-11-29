import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { FileStorage } from '../src/files/file-storage.js';
import { MemoryFileStorage } from '../src/files/memory-file-storage.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cityId } from './support/cities.js';
import { resetState } from './support/reset.js';
import { createUser } from './support/users.js';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 1)]);
let plates = 0;
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(512, 32)]);

let cotonouId: string;
describe('Photos des annonces (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let storage: MemoryFileStorage;
  let owner: Awaited<ReturnType<typeof createUser>>;
  let vehicleId: string;
  const http = () => request(app.getHttpServer());

  const createVehicle = async (data: Partial<Prisma.VehicleUncheckedCreateInput> = {}) =>
    (
      await prisma.vehicle.create({
        data: {
          ownerUserId: owner.user.id,
          createdById: owner.user.id,
          category: 'SEDAN',
          make: 'Toyota',
          model: 'Corolla',
          year: 2018,
          transmission: 'MANUAL',
          fuel: 'PETROL',
          seats: 5,
          airConditioning: true,
          color: 'Blanc',
          registrationNumber: `AB ${1000 + plates++} RB`,
          cityId: cotonouId,
          district: 'Akpakpa',
          dailyPrice: 25_000,
          depositAmount: 100_000,
          driverOption: 'WITHOUT_DRIVER',
          ...data,
        },
      })
    ).id;

  const upload = (view: string, content = JPEG, cookie = owner.cookie, id = vehicleId) =>
    http()
      .post(`/api/v1/vehicles/${id}/photos`)
      .set('Cookie', cookie)
      .field('view', view)
      .attach('file', content, 'photo.jpg');

  const addCompleteSet = async () => {
    const ids: string[] = [];
    for (const view of ['FRONT', 'BACK', 'SIDE', 'INTERIOR']) {
      ids.push((await upload(view).expect(201)).body.id as string);
    }
    return ids;
  };

  const publish = (id = vehicleId) =>
    prisma.vehicle.update({
      where: { id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    cotonouId = await cityId(app);
    prisma = app.get(PrismaService);
    storage = app.get(FileStorage) as MemoryFileStorage;
  });

  beforeEach(async () => {
    await resetState(app);
    storage.objects.clear();
    owner = await createUser(app, { roles: ['RENTER', 'OWNER'] });
    vehicleId = await createVehicle();
  });

  afterAll(async () => {
    await app.close();
  });

  it('ajoute les photos dans l’ordre, avec un lien temporaire tant que l’annonce n’est pas publiée', async () => {
    const first = await upload('FRONT').expect(201);
    expect(first.body).toMatchObject({ view: 'FRONT', position: 0, contentType: 'image/jpeg' });
    expect(first.body.url).toMatch(/^memory:\/\/vehicles\//);
    const second = await upload('BACK').expect(201);
    expect(second.body.position).toBe(1);
    expect(storage.objects.size).toBe(2);
  });

  it('refuse un PDF, un fichier renommé et un usage inconnu', async () => {
    expect((await upload('FRONT', PDF).expect(400)).body.message).toBe(
      'file: une photo (JPEG, PNG ou WebP) est attendue',
    );
    await upload('FRONT', Buffer.from('MZ exécutable')).expect(400);
    await upload('TOIT').expect(400);
    expect(storage.objects.size).toBe(0);
  });

  it('limite une annonce à 15 photos', async () => {
    for (let i = 0; i < 15; i++) await upload('OTHER').expect(201);
    const res = await upload('OTHER').expect(409);
    expect(res.body.message).toBe('15 photos au maximum par annonce.');
    expect(storage.objects.size).toBe(15);
  });

  it('réserve la gestion des photos au propriétaire', async () => {
    const stranger = await createUser(app);
    await upload('FRONT', JPEG, stranger.cookie).expect(404);
    await http()
      .get(`/api/v1/vehicles/${vehicleId}/photos`)
      .set('Cookie', stranger.cookie)
      .expect(404);
    await http().get(`/api/v1/vehicles/${vehicleId}/photos`).expect(401);
  });

  it('laisse le titulaire et le gérant gérer les photos d’un véhicule d’agence', async () => {
    const manager = await createUser(app);
    const agency = await prisma.agency.create({
      data: {
        name: 'Bill car',
        phone: '+2290196000001',
        city: 'Cotonou',
        createdById: owner.user.id,
        members: {
          create: [
            { userId: owner.user.id, role: 'OWNER' },
            { userId: manager.user.id, role: 'MANAGER' },
          ],
        },
      },
    });
    const agencyVehicle = await createVehicle({ ownerUserId: null, agencyId: agency.id });
    await upload('FRONT', JPEG, manager.cookie, agencyVehicle).expect(201);
    await upload('BACK', JPEG, owner.cookie, agencyVehicle).expect(201);

    await prisma.agency.update({ where: { id: agency.id }, data: { status: 'SUSPENDED' } });
    const blocked = await upload('SIDE', JPEG, manager.cookie, agencyVehicle).expect(403);
    expect(blocked.body.message).toBe('Cette agence est suspendue.');
  });

  it('réordonne les photos : la première devient la photo principale', async () => {
    const [front, back, side, interior] = await addCompleteSet();
    const res = await http()
      .put(`/api/v1/vehicles/${vehicleId}/photos/order`)
      .set('Cookie', owner.cookie)
      .send({ photoIds: [interior, front, back, side] })
      .expect(200);
    expect(res.body.map((p: { id: string; position: number }) => [p.id, p.position])).toEqual([
      [interior, 0],
      [front, 1],
      [back, 2],
      [side, 3],
    ]);

    await http()
      .put(`/api/v1/vehicles/${vehicleId}/photos/order`)
      .set('Cookie', owner.cookie)
      .send({ photoIds: [front, back, side] })
      .expect(400);
  });

  it('retire une photo et resserre l’ordre des autres', async () => {
    const [front, back, side] = await addCompleteSet();
    await http()
      .delete(`/api/v1/vehicles/${vehicleId}/photos/${back}`)
      .set('Cookie', owner.cookie)
      .expect(204);
    const list = await http()
      .get(`/api/v1/vehicles/${vehicleId}/photos`)
      .set('Cookie', owner.cookie);
    expect(
      list.body.map((p: { id: string; position: number }) => [p.id, p.position]).slice(0, 2),
    ).toEqual([
      [front, 0],
      [side, 1],
    ]);
    expect(storage.objects.size).toBe(3);
  });

  it('garde les vues obligatoires d’une annonce publiée', async () => {
    const [front] = await addCompleteSet();
    await upload('OTHER').expect(201);
    await publish();
    const res = await http()
      .delete(`/api/v1/vehicles/${vehicleId}/photos/${front}`)
      .set('Cookie', owner.cookie)
      .expect(409);
    expect(res.body.message).toBe(
      'Impossible de retirer cette photo d’une annonce en vérification ou publiée (photos manquantes : l’avant).',
    );
  });

  it('sert publiquement les photos d’une annonce publiée seulement, avec un cache long', async () => {
    const [front] = await addCompleteSet();
    await http().get(`/api/v1/vehicle-photos/${front}`).expect(404);

    await publish();
    const res = await http().get(`/api/v1/vehicle-photos/${front}`).expect(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(Buffer.from(res.body).equals(JPEG)).toBe(true);

    const list = await http()
      .get(`/api/v1/vehicles/${vehicleId}/photos`)
      .set('Cookie', owner.cookie);
    expect(list.body[0].url).toBe(`/api/v1/vehicle-photos/${front}`);

    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: { status: 'SUSPENDED', suspendedAt: new Date() },
    });
    await http().get(`/api/v1/vehicle-photos/${front}`).expect(404);
  });

  describe('miniatures', () => {
    const THUMBNAIL = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xdb]), Buffer.alloc(256, 2)]);
    const PNG = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(256, 3),
    ]);
    const withThumbnail = (view: string, thumbnail: Buffer) =>
      http()
        .post(`/api/v1/vehicles/${vehicleId}/photos`)
        .set('Cookie', owner.cookie)
        .field('view', view)
        .attach('file', JPEG, 'photo.jpg')
        .attach('thumbnail', thumbnail, 'miniature.jpg');

    it('range la miniature à côté de la photo et la sert aux listes une fois l’annonce publiée', async () => {
      const { body } = await withThumbnail('FRONT', THUMBNAIL).expect(201);
      expect(body.thumbnailUrl).toMatch(/^memory:\/\/vehicles\/.+-miniature/);
      expect(storage.objects.size).toBe(2);

      await publish();
      const list = await http()
        .get(`/api/v1/vehicles/${vehicleId}/photos`)
        .set('Cookie', owner.cookie);
      expect(list.body[0].thumbnailUrl).toBe(`/api/v1/vehicle-photos/${body.id}?taille=miniature`);

      const small = await http()
        .get(`/api/v1/vehicle-photos/${body.id}?taille=miniature`)
        .expect(200);
      expect(small.headers['content-type']).toBe('image/jpeg');
      expect(Buffer.from(small.body).equals(THUMBNAIL)).toBe(true);
      const large = await http().get(`/api/v1/vehicle-photos/${body.id}`).expect(200);
      expect(Buffer.from(large.body).equals(JPEG)).toBe(true);
      await http().get(`/api/v1/vehicle-photos/${body.id}?taille=enorme`).expect(400);
    });

    it('sert la photo en grand format quand elle a été envoyée sans miniature', async () => {
      const { body } = await upload('FRONT').expect(201);
      await publish();
      const res = await http()
        .get(`/api/v1/vehicle-photos/${body.id}?taille=miniature`)
        .expect(200);
      expect(Buffer.from(res.body).equals(JPEG)).toBe(true);
    });

    it('refuse une miniature qui n’est pas un JPEG ou qui est trop lourde', async () => {
      expect((await withThumbnail('FRONT', PNG).expect(400)).body.message).toBe(
        'thumbnail: une miniature JPEG est attendue',
      );
      const heavy = Buffer.concat([THUMBNAIL, Buffer.alloc(300 * 1024, 1)]);
      expect((await withThumbnail('FRONT', heavy).expect(400)).body.message).toBe(
        'thumbnail: 300 Ko au maximum',
      );
      expect(storage.objects.size).toBe(0);
    });

    it('supprime la miniature avec la photo', async () => {
      const { body } = await withThumbnail('OTHER', THUMBNAIL).expect(201);
      await http()
        .delete(`/api/v1/vehicles/${vehicleId}/photos/${body.id}`)
        .set('Cookie', owner.cookie)
        .expect(204);
      expect(storage.objects.size).toBe(0);
    });
  });

  it('refuse les photos d’une annonce archivée', async () => {
    await prisma.vehicle.update({ where: { id: vehicleId }, data: { status: 'ARCHIVED' } });
    await upload('FRONT').expect(409);
  });
});
