import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PaymentsService } from '../../src/payments/payments.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { inDays } from './bookings.js';
import type { FakePaymentProvider } from './fake-payment.provider.js';
import { createUser } from './users.js';

type Actor = Awaited<ReturnType<typeof createUser>>;

// Réservation demandée, acceptée puis payée par Mobile Money (7 jours à partir de `from` : 157 500 FCFA,
// caution 100 000 FCFA sans chauffeur).
export async function paidBooking(
  app: INestApplication<App>,
  provider: FakePaymentProvider,
  input: {
    renter: Actor;
    manager: Actor;
    vehicleId: string;
    from?: number;
    withDriver?: boolean;
    expectedTotalAmount?: number;
  },
): Promise<string> {
  const http = () => request(app.getHttpServer());
  const from = input.from ?? 10;
  const created = await http()
    .post('/api/v1/bookings')
    .set('Cookie', input.renter.cookie)
    .send({
      vehicleId: input.vehicleId,
      startsOn: inDays(from),
      endsOn: inDays(from + 6),
      withDriver: input.withDriver ?? false,
      expectedTotalAmount: input.expectedTotalAmount ?? 157_500,
    })
    .expect(201);
  const id = created.body.id as string;
  await http()
    .post(`/api/v1/bookings/received/${id}/accept`)
    .set('Cookie', input.manager.cookie)
    .expect(200);
  const payment = await http()
    .post(`/api/v1/bookings/mine/${id}/payments`)
    .set('Cookie', input.renter.cookie)
    .send({ method: 'MOBILE_MONEY', network: 'MTN', phone: input.renter.user.phone })
    .expect(201);
  provider.settle(provider.last().reference, 'SUCCEEDED');
  await app.get(PaymentsService).check(payment.body.id as string);
  return id;
}

// Agence vérifiée avec son titulaire, un gérant et un chauffeur.
export async function agencyTeam(app: INestApplication, holder: Actor) {
  const prisma = app.get(PrismaService);
  const manager = await createUser(app, { firstName: 'Awa', lastName: 'Kossou' });
  const driver = await createUser(app, { firstName: 'Sèna', lastName: 'Houngbo' });
  const agency = await prisma.agency.create({
    data: {
      name: 'Cotonou Auto Location',
      phone: '+2290196000001',
      city: 'Cotonou',
      status: 'VERIFIED',
      createdById: holder.user.id,
      members: {
        create: [
          { userId: holder.user.id, role: 'OWNER' },
          { userId: manager.user.id, role: 'MANAGER' },
          { userId: driver.user.id, role: 'DRIVER' },
        ],
      },
    },
  });
  return { agency, manager, driver };
}
