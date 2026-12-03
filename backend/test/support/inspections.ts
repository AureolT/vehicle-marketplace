import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { INSPECTION_POLICY } from '../../src/inspections/inspection-rules.js';

export const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
export const pdf = Buffer.from('%PDF-1.7\n%%EOF');

export type InspectionSlug = 'departure' | 'return';

export const inspectionPath = (bookingId: string, kind: InspectionSlug) =>
  `/api/v1/bookings/${bookingId}/inspections/${kind}`;

export function uploadPhoto(
  app: INestApplication<App>,
  bookingId: string,
  kind: InspectionSlug,
  cookie: string,
  fileKind: string,
  { file = jpeg, damageId }: { file?: Buffer; damageId?: string } = {},
) {
  const req = request(app.getHttpServer())
    .post(`${inspectionPath(bookingId, kind)}/files`)
    .set('Cookie', cookie)
    .field('kind', fileKind)
    .attach('file', file, 'photo.jpg');
  return damageId ? req.field('damageId', damageId) : req;
}

// Les 8 vues obligatoires et les relevés.
export async function fillInspection(
  app: INestApplication<App>,
  bookingId: string,
  kind: InspectionSlug,
  cookie: string,
  readings: Record<string, unknown> = {},
) {
  for (const view of INSPECTION_POLICY.requiredViews) {
    await uploadPhoto(app, bookingId, kind, cookie, view).expect(201);
  }
  await request(app.getHttpServer())
    .put(inspectionPath(bookingId, kind))
    .set('Cookie', cookie)
    .send({ odometerKm: 84_312, fuelLevel: 'THREE_QUARTERS', cleanliness: 'CLEAN', ...readings })
    .expect(200);
}

// État des lieux de départ rempli, envoyé et signé par le locataire : la location est en cours.
export async function startRental(
  app: INestApplication<App>,
  bookingId: string,
  manager: { cookie: string },
  renter: { cookie: string },
) {
  const http = () => request(app.getHttpServer());
  await fillInspection(app, bookingId, 'departure', manager.cookie);
  await http()
    .post(`${inspectionPath(bookingId, 'departure')}/submit`)
    .set('Cookie', manager.cookie)
    .expect(200);
  await http()
    .post(`${inspectionPath(bookingId, 'departure')}/sign`)
    .set('Cookie', renter.cookie)
    .send({ version: 1 })
    .expect(200);
}
