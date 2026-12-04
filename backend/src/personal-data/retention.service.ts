import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { FileStorage } from '../files/file-storage.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { DataExportService } from './data-export.service.js';

// Durées de conservation (documentation/MISE_EN_PRODUCTION.md, « Durées de conservation »).
export const RETENTION_POLICY = {
  inspectionPhotosDays: 365,
  disputeMessagesDays: 365,
  auditDays: 365,
  rejectedVerificationFilesDays: 30,
  batchSize: 500,
} as const;

// Journal d'audit : les entrées liées à de l'argent suivent les pièces comptables (10 ans).
export const MONEY_AUDIT_PREFIXES = [
  'payment.',
  'transfer.',
  'refund.',
  'payout_account.',
  'booking.',
  'contract.',
  'dispute.',
  'admin.payment.',
  'admin.transfer.',
] as const;

const DAY_MS = 24 * 3600 * 1000;
const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY_MS);

export interface RetentionReport {
  exportsExpired: number;
  accountsErased: number;
  inspectionFiles: number;
  disputeMessages: number;
  verificationFiles: number;
  auditEvents: number;
}

// Purges planifiées (CU-DON-01) : chaque nuit, file des travaux (`retention`).
@Injectable()
export class RetentionService implements OnModuleInit {
  private readonly logger = new Logger(RetentionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly jobs: PaymentJobs,
    private readonly exports: DataExportService,
    private readonly deletions: AccountDeletionService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.jobs.handle('retention', async () => {
      await this.purge();
    });
  }

  async purge(now = new Date()): Promise<RetentionReport> {
    const { expired } = await this.exports.sweep(now);
    const report: RetentionReport = {
      exportsExpired: expired,
      accountsErased: await this.deletions.eraseDue(now),
      inspectionFiles: await this.inspectionFiles(now),
      disputeMessages: await this.disputeMessages(now),
      verificationFiles: await this.verificationFiles(now),
      auditEvents: await this.auditEvents(now),
    };
    this.logger.log(`Purges de conservation : ${JSON.stringify(report)}`);
    await this.audit.record({
      action: 'retention.purged',
      metadata: report as unknown as Prisma.InputJsonValue,
    });
    return report;
  }

  // Photos des états des lieux : 1 an après la fin de la location (ou son annulation), et 1 an après la
  // décision ou le retrait d'un litige sur la réservation ; jamais pendant un litige ouvert.
  private async inspectionFiles(now: Date): Promise<number> {
    const cutoff = ago(now, RETENTION_POLICY.inspectionPhotosDays);
    const where: Prisma.InspectionFileWhereInput = {
      inspection: {
        booking: {
          OR: [{ completedAt: { lte: cutoff } }, { cancelledAt: { lte: cutoff } }],
          disputes: {
            none: {
              OR: [
                { status: { in: ['OPEN', 'IN_REVIEW'] } },
                { resolvedAt: { gt: cutoff } },
                { withdrawnAt: { gt: cutoff } },
              ],
            },
          },
        },
      },
    };
    let total = 0;
    for (;;) {
      const files = await this.prisma.inspectionFile.findMany({
        where,
        select: { id: true, storageKey: true },
        take: RETENTION_POLICY.batchSize,
      });
      if (files.length === 0) return total;
      for (const file of files) await this.storage.delete(file.storageKey);
      await this.prisma.inspectionFile.deleteMany({
        where: { id: { in: files.map((file) => file.id) } },
      });
      total += files.length;
    }
  }

  // Messages et pièces d'un litige : 1 an après la décision ou le retrait. La décision et ses montants
  // restent (pièces comptables).
  private async disputeMessages(now: Date): Promise<number> {
    const cutoff = ago(now, RETENTION_POLICY.disputeMessagesDays);
    const where: Prisma.DisputeMessageWhereInput = {
      dispute: {
        OR: [
          { status: 'RESOLVED', resolvedAt: { lte: cutoff } },
          { status: 'WITHDRAWN', withdrawnAt: { lte: cutoff } },
        ],
      },
    };
    let total = 0;
    for (;;) {
      const messages = await this.prisma.disputeMessage.findMany({
        where,
        select: { id: true, files: { select: { storageKey: true } } },
        take: RETENTION_POLICY.batchSize,
      });
      if (messages.length === 0) return total;
      for (const file of messages.flatMap((message) => message.files)) {
        await this.storage.delete(file.storageKey);
      }
      await this.prisma.disputeMessage.deleteMany({
        where: { id: { in: messages.map((message) => message.id) } },
      });
      total += messages.length;
    }
  }

  // Pièces d'identité et permis refusés : effacés 30 jours après le refus. Les fichiers envoyés mais
  // jamais rattachés à une demande le sont 30 jours après l'envoi.
  private async verificationFiles(now: Date): Promise<number> {
    const cutoff = ago(now, RETENTION_POLICY.rejectedVerificationFilesDays);
    const rejected: Prisma.VerificationDocumentWhereInput = {
      request: {
        status: 'REJECTED',
        kind: { in: ['IDENTITY', 'DRIVER_LICENSE'] },
        reviewedAt: { lte: cutoff },
      },
    };
    const refusedFiles = await this.prisma.verificationDocument.findMany({
      where: rejected,
      select: { fileId: true },
    });
    await this.prisma.verificationDocument.deleteMany({ where: rejected });
    let total = 0;
    for (;;) {
      const files = await this.prisma.storedFile.findMany({
        where: {
          verificationDocuments: { none: {} },
          OR: [
            { id: { in: refusedFiles.map((document) => document.fileId) } },
            { createdAt: { lte: cutoff } },
          ],
        },
        select: { id: true, storageKey: true },
        take: RETENTION_POLICY.batchSize,
      });
      if (files.length === 0) return total;
      for (const file of files) await this.storage.delete(file.storageKey);
      await this.prisma.storedFile.deleteMany({
        where: { id: { in: files.map((file) => file.id) } },
      });
      total += files.length;
    }
  }

  // Journal d'audit : 1 an, sauf les entrées liées à de l'argent.
  private async auditEvents(now: Date): Promise<number> {
    const { count } = await this.prisma.auditEvent.deleteMany({
      where: {
        createdAt: { lte: ago(now, RETENTION_POLICY.auditDays) },
        // `targetType` peut être vide : un simple NOT IN écarterait ces lignes (NULL en SQL).
        OR: [{ targetType: null }, { targetType: { notIn: ['payment', 'transfer'] } }],
        NOT: MONEY_AUDIT_PREFIXES.map((prefix) => ({ action: { startsWith: prefix } })),
      },
    });
    return count;
  }
}
