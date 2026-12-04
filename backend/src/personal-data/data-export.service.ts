import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import { FileStorage } from '../files/file-storage.js';
import { type DataExport, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DataExportBuilder } from './data-export.builder.js';
import { createZip } from './zip.js';

export const DATA_EXPORT_POLICY = {
  // Une demande au plus par 24 heures ; archive lisible 7 jours ; lien signé valable 10 minutes.
  minHoursBetweenRequests: 24,
  keepDays: 7,
  linkSeconds: 10 * 60,
  // Une préparation bloquée (redémarrage) est reprise par le balayage après ce délai.
  stuckMinutes: 30,
} as const;

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const toDataExportDto = (row: DataExport) => ({
  id: row.id,
  status: row.status,
  createdAt: row.createdAt,
  readyAt: row.readyAt,
  expiresAt: row.expiresAt,
  size: row.size,
});

// Copie des données (CU-DON-01) : archive ZIP préparée par la file des travaux, gardée 7 jours.
@Injectable()
export class DataExportService implements OnModuleInit {
  private readonly logger = new Logger(DataExportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly builder: DataExportBuilder,
    private readonly jobs: PaymentJobs,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.jobs.handle('data-export', async ({ exportId }) => {
      await this.prepare(exportId);
    });
  }

  latest(userId: string) {
    return this.prisma.dataExport.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async request(
    userId: string,
    context: RequestContext & { operatorId?: string },
    now = new Date(),
  ): Promise<DataExport> {
    const previous = await this.latest(userId);
    if (previous?.status === 'PENDING') {
      throw new ConflictException('Une copie de vos données est déjà en préparation.');
    }
    const nextAllowed = previous
      ? previous.createdAt.getTime() + DATA_EXPORT_POLICY.minHoursBetweenRequests * HOUR_MS
      : 0;
    if (!context.operatorId && previous?.status !== 'FAILED' && nextAllowed > now.getTime()) {
      throw new HttpException(
        `Une copie a déjà été demandée ces dernières 24 heures. Nouvelle demande possible à partir du ${new Date(nextAllowed).toLocaleString('fr-FR', { timeZone: 'Africa/Porto-Novo', dateStyle: 'long', timeStyle: 'short' })}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    let created: DataExport;
    try {
      created = await this.prisma.dataExport.create({
        data: { userId, requestedById: context.operatorId ?? null },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Une copie de vos données est déjà en préparation.');
      }
      throw error;
    }
    await this.jobs.add('data-export', { exportId: created.id }, { jobId: `export-${created.id}` });
    await this.audit.record({
      action: context.operatorId ? 'admin.user.data_export.requested' : 'data.export.requested',
      actorId: context.operatorId ?? userId,
      targetType: 'user',
      targetId: userId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      metadata: { exportId: created.id },
    });
    return created;
  }

  // Préparation de l'archive (travail `data-export`) : rejouable, une archive déjà prête n'est pas refaite.
  async prepare(exportId: string, now = new Date()): Promise<void> {
    const row = await this.prisma.dataExport.findUnique({ where: { id: exportId } });
    if (!row || row.status !== 'PENDING') return;
    let zip: Buffer;
    try {
      zip = createZip(await this.builder.build(row.userId, now), now);
    } catch (error) {
      this.logger.error(`Copie ${exportId} non préparée : ${(error as Error).message}`);
      await this.prisma.dataExport.updateMany({
        where: { id: exportId, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
      return;
    }
    const storageKey = `exports/${row.userId}/${row.id}/dohoun-mes-donnees.zip`;
    await this.storage.put(storageKey, zip, 'application/zip');
    const expiresAt = new Date(now.getTime() + DATA_EXPORT_POLICY.keepDays * DAY_MS);
    const notification = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.dataExport.updateMany({
        where: { id: exportId, status: 'PENDING' },
        data: { status: 'READY', storageKey, size: zip.length, readyAt: now, expiresAt },
      });
      if (count === 0) return null;
      return this.notifications.record(
        {
          userId: row.userId,
          type: 'DATA_EXPORT_READY',
          title: 'Copie de vos données prête',
          body: `La copie de vos données Dohoun est prête. Téléchargez-la depuis « Mes données » avant le ${expiresAt.toLocaleDateString('fr-FR', { timeZone: 'Africa/Porto-Novo', dateStyle: 'long' })} : elle sera ensuite effacée.`,
          link: '/compte/donnees',
        },
        tx,
      );
    });
    if (!notification) {
      await this.storage.delete(storageKey);
      return;
    }
    await this.notifications.scheduleEmail(notification.id);
    await this.audit.record({
      action: 'data.export.ready',
      targetType: 'user',
      targetId: row.userId,
      metadata: { exportId, size: zip.length },
    });
  }

  async downloadUrl(userId: string, exportId: string, context: RequestContext, now = new Date()) {
    const row = await this.prisma.dataExport.findFirst({
      where: { id: exportId, userId, status: 'READY', expiresAt: { gt: now } },
    });
    if (!row?.storageKey) throw new NotFoundException('Copie introuvable ou expirée.');
    const url = await this.storage.signedUrl(row.storageKey, DATA_EXPORT_POLICY.linkSeconds);
    await this.prisma.dataExport.update({
      where: { id: row.id },
      data: { downloadedAt: row.downloadedAt ?? now },
    });
    await this.audit.record({
      action: 'data.export.downloaded',
      actorId: userId,
      targetType: 'user',
      targetId: userId,
      ...context,
      metadata: { exportId },
    });
    return {
      url,
      expiresAt: new Date(now.getTime() + DATA_EXPORT_POLICY.linkSeconds * 1000),
    };
  }

  // Balayage quotidien : archives expirées effacées, préparations bloquées relancées.
  async sweep(now = new Date()): Promise<{ expired: number; restarted: number }> {
    const expired = await this.prisma.dataExport.findMany({
      where: { status: 'READY', expiresAt: { lte: now } },
      select: { id: true, storageKey: true },
    });
    for (const row of expired) {
      if (row.storageKey) await this.storage.delete(row.storageKey);
      await this.prisma.dataExport.update({
        where: { id: row.id },
        data: { status: 'EXPIRED', storageKey: null },
      });
    }
    const stuck = await this.prisma.dataExport.findMany({
      where: {
        status: 'PENDING',
        createdAt: { lte: new Date(now.getTime() - DATA_EXPORT_POLICY.stuckMinutes * 60_000) },
      },
      select: { id: true },
    });
    for (const { id } of stuck) await this.jobs.add('data-export', { exportId: id });
    return { expired: expired.length, restarted: stuck.length };
  }

  // Effacement du compte : archives et lignes supprimées.
  async removeAll(userId: string): Promise<void> {
    const rows = await this.prisma.dataExport.findMany({
      where: { userId },
      select: { storageKey: true },
    });
    for (const row of rows) if (row.storageKey) await this.storage.delete(row.storageKey);
    await this.prisma.dataExport.deleteMany({ where: { userId } });
  }
}
