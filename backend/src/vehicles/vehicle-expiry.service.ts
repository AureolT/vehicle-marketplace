import { Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Prisma, VerificationRequest } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const EXPIRY_POLICY = {
  reminderDays: 30,
  batchSize: 200,
} as const;

type DocumentKey = 'insurance' | 'inspection';

const DOCUMENTS: Record<
  DocumentKey,
  {
    label: string;
    expires: 'insuranceExpiresOn' | 'inspectionExpiresOn';
    reminded: 'insuranceRemindedAt' | 'inspectionRemindedAt';
  }
> = {
  insurance: {
    label: 'L’assurance',
    expires: 'insuranceExpiresOn',
    reminded: 'insuranceRemindedAt',
  },
  inspection: {
    label: 'La visite technique',
    expires: 'inspectionExpiresOn',
    reminded: 'inspectionRemindedAt',
  },
};

const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
const startOfDay = (date: Date) => new Date(date.toISOString().slice(0, 10));
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 24 * 3600 * 1000);

export interface ExpiryRun {
  reminders: number;
  suspensions: number;
}

const vehicleWithDocuments = {
  id: true,
  make: true,
  model: true,
  ownerUserId: true,
  agencyId: true,
  verifications: {
    where: { kind: 'VEHICLE', status: 'APPROVED' },
    orderBy: { reviewedAt: 'desc' },
    take: 1,
  },
} satisfies Prisma.VehicleSelect;

type CheckedVehicle = Prisma.VehicleGetPayload<{ select: typeof vehicleWithDocuments }>;

@Injectable()
export class VehicleExpiryService {
  private readonly logger = new Logger(VehicleExpiryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // Les dates en vigueur sont celles du dernier dossier « Véhicule » validé. Une annonce publiée dont
  // l'assurance ou la visite technique est expirée est suspendue, même si un renouvellement est en cours
  // d'examen : un véhicule non assuré ne doit pas être loué.
  async run(now = new Date()): Promise<ExpiryRun> {
    const today = startOfDay(now);
    const reminderLimit = addDays(today, EXPIRY_POLICY.reminderDays);
    const result: ExpiryRun = { reminders: 0, suspensions: 0 };
    let cursor: string | undefined;

    for (;;) {
      const vehicles = await this.prisma.vehicle.findMany({
        where: { status: 'PUBLISHED', ...(cursor ? { id: { gt: cursor } } : {}) },
        orderBy: { id: 'asc' },
        take: EXPIRY_POLICY.batchSize,
        select: vehicleWithDocuments,
      });
      for (const vehicle of vehicles) {
        const current = vehicle.verifications[0];
        if (!current) continue;
        const expired = (Object.keys(DOCUMENTS) as DocumentKey[]).filter(
          (key) => current[DOCUMENTS[key].expires]! < today,
        );
        if (expired.length > 0) {
          if (await this.suspend(vehicle, current, expired)) result.suspensions++;
          continue;
        }
        for (const key of Object.keys(DOCUMENTS) as DocumentKey[]) {
          const { expires, reminded } = DOCUMENTS[key];
          if (current[expires]! <= reminderLimit && !current[reminded]) {
            if (await this.remind(vehicle, current, key)) result.reminders++;
          }
        }
      }
      if (vehicles.length < EXPIRY_POLICY.batchSize) break;
      cursor = vehicles.at(-1)!.id;
    }
    if (result.reminders || result.suspensions) {
      this.logger.log(
        `Échéances : ${result.reminders} rappel(s), ${result.suspensions} suspension(s)`,
      );
    }
    return result;
  }

  private async remind(vehicle: CheckedVehicle, current: VerificationRequest, key: DocumentKey) {
    const { label, expires, reminded } = DOCUMENTS[key];
    const name = `${vehicle.make} ${vehicle.model}`;
    const ids = await this.prisma.$transaction(async (tx) => {
      // Mise à jour conditionnelle : un seul rappel par document, même si la tâche est relancée.
      const { count } = await tx.verificationRequest.updateMany({
        where: { id: current.id, [reminded]: null },
        data: { [reminded]: new Date() },
      });
      if (count === 0) return [];
      const recipients = await this.recipients(tx, vehicle);
      const created = await Promise.all(
        recipients.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'VEHICLE_DOCUMENT_EXPIRING',
              title: `${label} de votre ${name} expire bientôt`,
              body: `${label} de votre ${name} expire le ${dayFormat.format(current[expires]!)}. Envoyez le document à jour pour que l’annonce reste en ligne.`,
              link: `/compte/vehicules/${vehicle.id}#documents`,
            },
            tx,
          ),
        ),
      );
      return created.map((notification) => notification.id);
    });
    for (const id of ids) await this.notifications.scheduleEmail(id);
    return ids.length > 0;
  }

  private async suspend(
    vehicle: CheckedVehicle,
    current: VerificationRequest,
    expired: DocumentKey[],
  ) {
    const name = `${vehicle.make} ${vehicle.model}`;
    const reason = expired
      .map(
        (key) =>
          `${DOCUMENTS[key].label} a expiré le ${dayFormat.format(current[DOCUMENTS[key].expires]!)}`,
      )
      .join(' ; ');
    const ids = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.vehicle.updateMany({
        where: { id: vehicle.id, status: 'PUBLISHED' },
        data: {
          status: 'SUSPENDED',
          suspendedAt: new Date(),
          suspensionReason: reason.slice(0, 500),
        },
      });
      if (count === 0) return [];
      const recipients = await this.recipients(tx, vehicle);
      const created = await Promise.all(
        recipients.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'VEHICLE_SUSPENDED',
              title: 'Annonce suspendue',
              body: `${reason} : l’annonce de votre ${name} n’est plus visible. Envoyez les documents à jour pour la republier.`,
              link: `/compte/vehicules/${vehicle.id}#documents`,
            },
            tx,
          ),
        ),
      );
      return created.map((notification) => notification.id);
    });
    if (ids.length === 0) return false;
    await this.audit.record({
      action: 'vehicle.suspended',
      targetType: 'vehicle',
      targetId: vehicle.id,
      metadata: { reason, verificationId: current.id },
    });
    for (const id of ids) await this.notifications.scheduleEmail(id);
    return true;
  }

  // Le propriétaire particulier, ou le titulaire et les gérants de l'agence.
  private async recipients(tx: Prisma.TransactionClient, vehicle: CheckedVehicle) {
    if (vehicle.ownerUserId) return [vehicle.ownerUserId];
    const members = await tx.agencyMember.findMany({
      where: { agencyId: vehicle.agencyId!, role: { in: ['OWNER', 'MANAGER'] } },
      select: { userId: true },
    });
    return [...new Set(members.map((member) => member.userId))];
  }
}
