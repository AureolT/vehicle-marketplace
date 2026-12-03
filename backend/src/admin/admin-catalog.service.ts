import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { BOOKING_POLICY } from '../bookings/booking-rules.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import type { Env } from '../config/env.schema.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AuditQuery,
  CityOrderInput,
  NewCityInput,
  UpdateCityInput,
} from './admin-catalog.schemas.js';

const AUDIT_PAGE_SIZE = 50;

// Identifiant lisible d'une ville : minuscules, sans accents, mots séparés par des tirets.
export const citySlug = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// Réglages montrés en lecture seule : les changer reste un déploiement (ADMINISTRATION.md). Les
// variables d'environnement, puis les règles fixées dans le code.
const ENV_SETTINGS: { key: keyof Env; group: string; label: string; unit?: string }[] = [
  {
    key: 'BOOKING_COMMISSION_RATE_BPS',
    group: 'Argent',
    label: 'Commission de Dohoun',
    unit: 'points de base (100 = 1 %)',
  },
  { key: 'PAYMENT_PROVIDER', group: 'Argent', label: 'Agrégateur de paiement' },
  { key: 'PAYMENT_CARD_ENABLED', group: 'Argent', label: 'Paiement par carte proposé' },
  {
    key: 'PAYMENT_FEES_PAID_BY',
    group: 'Argent',
    label: 'Frais Mobile Money des paiements à la charge de',
  },
  {
    key: 'PAYMENT_MOBILE_MONEY_MAX_AMOUNT',
    group: 'Argent',
    label: 'Plafond d’un paiement Mobile Money',
    unit: 'FCFA',
  },
  { key: 'PAYOUT_FEES_PAID_BY', group: 'Argent', label: 'Frais des versements à la charge de' },
  {
    key: 'PAYOUT_MAX_AMOUNT',
    group: 'Argent',
    label: 'Plafond d’un virement (au-delà, découpé)',
    unit: 'FCFA',
  },
  { key: 'PAYOUT_MAX_ATTEMPTS', group: 'Argent', label: 'Essais d’envoi d’un virement' },
  {
    key: 'PAYOUT_ACCOUNT_HOLD_HOURS',
    group: 'Argent',
    label: 'Délai de sécurité après un changement de compte',
    unit: 'heures',
  },
  {
    key: 'PAYMENT_GRACE_MINUTES',
    group: 'Réservations',
    label: 'Marge après le délai de paiement',
    unit: 'minutes',
  },
  {
    key: 'INSPECTION_OPENS_DAYS_BEFORE',
    group: 'États des lieux',
    label: 'Ouverture avant le départ',
    unit: 'jours',
  },
  {
    key: 'RETURN_RESPONSE_HOURS',
    group: 'États des lieux',
    label: 'Réponse du locataire au retour',
    unit: 'heures',
  },
  {
    key: 'RETURN_INSPECTION_DEADLINE_HOURS',
    group: 'États des lieux',
    label: 'État des lieux de retour après la fin',
    unit: 'heures',
  },
  { key: 'REVIEW_WINDOW_DAYS', group: 'Avis', label: 'Délai pour laisser un avis', unit: 'jours' },
  {
    key: 'REVIEW_MIN_FOR_AVERAGE',
    group: 'Avis',
    label: 'Avis nécessaires pour afficher une moyenne',
  },
  {
    key: 'DISPUTE_WINDOW_DAYS',
    group: 'Litiges',
    label: 'Ouverture après la fin de la location',
    unit: 'jours',
  },
  {
    key: 'DISPUTE_RESPONSE_HOURS',
    group: 'Litiges',
    label: 'Délai de réponse de l’autre partie',
    unit: 'heures',
  },
  {
    key: 'DISPUTE_DECISION_DAYS',
    group: 'Litiges',
    label: 'Décision visée après l’ouverture',
    unit: 'jours',
  },
];

const CODE_SETTINGS = [
  {
    key: 'responseHours',
    group: 'Réservations',
    label: 'Délai de réponse du loueur',
    value: BOOKING_POLICY.responseHours,
    unit: 'heures',
  },
  {
    key: 'paymentHours',
    group: 'Réservations',
    label: 'Délai de paiement après acceptation',
    value: BOOKING_POLICY.paymentHours,
    unit: 'heures',
  },
  {
    key: 'freeCancellationHours',
    group: 'Réservations',
    label: 'Annulation sans frais jusqu’à',
    value: BOOKING_POLICY.freeCancellationHours,
    unit: 'heures avant le départ',
  },
  {
    key: 'maxPendingPerRenter',
    group: 'Réservations',
    label: 'Demandes en attente par locataire',
    value: BOOKING_POLICY.maxPendingPerRenter,
  },
];

// Villes, réglages et journal d'audit (CU-ADM-04, variantes B à D).
@Injectable()
export class AdminCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async cities(countryCode: string) {
    const cities = await this.prisma.city.findMany({
      where: { countryCode },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { vehicles: { where: { status: 'PUBLISHED' } } } } },
    });
    return cities.map((city) => ({
      id: city.id,
      countryCode: city.countryCode,
      name: city.name,
      slug: city.slug,
      active: city.active,
      position: city.position,
      publishedVehicles: city._count.vehicles,
    }));
  }

  async addCity(admin: AuthenticatedUser, input: NewCityInput, context: RequestContext) {
    const last = await this.prisma.city.aggregate({
      where: { countryCode: input.countryCode },
      _max: { position: true },
    });
    const city = await this.unique(() =>
      this.prisma.city.create({
        data: {
          countryCode: input.countryCode,
          name: input.name,
          slug: citySlug(input.name),
          active: input.active,
          position: (last._max.position ?? 0) + 1,
        },
      }),
    );
    await this.record(admin, 'admin.city.created', city.id, context, {
      name: city.name,
      active: city.active,
    });
    return this.cityView(city.id);
  }

  async updateCity(
    admin: AuthenticatedUser,
    cityId: string,
    input: UpdateCityInput,
    context: RequestContext,
  ) {
    const before = await this.prisma.city.findUnique({ where: { id: cityId } });
    if (!before) throw new NotFoundException('Ville introuvable.');
    await this.unique(() =>
      this.prisma.city.update({
        where: { id: cityId },
        data: {
          ...(input.name !== undefined ? { name: input.name, slug: citySlug(input.name) } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
        },
      }),
    );
    await this.record(admin, 'admin.city.updated', cityId, context, {
      before: { name: before.name, active: before.active },
      after: input,
    });
    return this.cityView(cityId);
  }

  // Nouvel ordre de la liste : toutes les villes du pays, dans l'ordre voulu.
  async orderCities(admin: AuthenticatedUser, input: CityOrderInput, context: RequestContext) {
    const cities = await this.prisma.city.findMany({
      where: { countryCode: input.countryCode },
      select: { id: true },
    });
    const known = new Set(cities.map(({ id }) => id));
    if (input.ids.length !== known.size || input.ids.some((id) => !known.has(id))) {
      throw new ConflictException('La liste a changé : rechargez les villes du pays.');
    }
    await this.prisma.$transaction(
      input.ids.map((id, index) =>
        this.prisma.city.update({ where: { id }, data: { position: index + 1 } }),
      ),
    );
    await this.record(admin, 'admin.city.reordered', input.countryCode, context, {
      ids: input.ids,
    });
    return this.cities(input.countryCode);
  }

  settings() {
    return [
      ...ENV_SETTINGS.map((setting) => ({
        key: setting.key,
        group: setting.group,
        label: setting.label,
        value: String(this.config.get(setting.key, { infer: true }) ?? ''),
        unit: setting.unit ?? null,
      })),
      ...CODE_SETTINGS.map((setting) => ({
        ...setting,
        value: String(setting.value),
        unit: setting.unit ?? null,
      })),
    ];
  }

  // Journal d'audit en lecture seule : du plus récent au plus ancien, 50 par page.
  async auditLog(query: AuditQuery) {
    const where: Prisma.AuditEventWhereInput = {
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lt: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
    const targetIds = query.reference ? await this.referenceTargets(query.reference) : null;
    if (targetIds) where.targetId = { in: targetIds };
    const [rows, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * AUDIT_PAGE_SIZE,
        take: AUDIT_PAGE_SIZE,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);
    const actors = await this.prisma.user.findMany({
      where: { id: { in: rows.flatMap((row) => row.actorId ?? []) } },
      select: { id: true, firstName: true, lastName: true },
    });
    return {
      data: rows.map((row) => {
        const actor = actors.find(({ id }) => id === row.actorId);
        return {
          id: row.id,
          action: row.action,
          actorId: row.actorId,
          actor: actor ? `${actor.firstName} ${actor.lastName}` : null,
          targetType: row.targetType,
          targetId: row.targetId,
          ipAddress: row.ipAddress,
          metadata: row.metadata ?? null,
          createdAt: row.createdAt.toISOString(),
        };
      }),
      page: query.page,
      pageSize: AUDIT_PAGE_SIZE,
      total,
    };
  }

  // Une référence lisible (DH-…, LIT-…) désigne la réservation ou le litige, et ses virements.
  private async referenceTargets(reference: string): Promise<string[]> {
    const value = reference.trim().toUpperCase();
    const [bookings, disputes] = await Promise.all([
      this.prisma.booking.findMany({
        where: { reference: value },
        select: {
          id: true,
          transfers: { select: { id: true } },
          payments: { select: { id: true } },
        },
      }),
      this.prisma.dispute.findMany({ where: { reference: value }, select: { id: true } }),
    ]);
    return [
      reference.trim(),
      ...bookings.flatMap((booking) => [
        booking.id,
        ...booking.transfers.map(({ id }) => id),
        ...booking.payments.map(({ id }) => id),
      ]),
      ...disputes.map(({ id }) => id),
    ];
  }

  private async cityView(cityId: string) {
    const city = await this.prisma.city.findUniqueOrThrow({ where: { id: cityId } });
    return (await this.cities(city.countryCode)).find(({ id }) => id === cityId)!;
  }

  private async unique<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Cette ville existe déjà dans ce pays.');
      }
      throw error;
    }
  }

  private record(
    admin: AuthenticatedUser,
    action: string,
    targetId: string,
    context: RequestContext,
    metadata: Prisma.InputJsonObject,
  ) {
    return this.audit.record({
      action,
      actorId: admin.id,
      targetType: 'city',
      targetId,
      ...context,
      metadata,
    });
  }
}
