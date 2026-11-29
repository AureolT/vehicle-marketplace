import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import { FileStorage } from '../files/file-storage.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReviewListQuery } from './verification.schemas.js';
import { toVerificationDto, VerificationService } from './verification.service.js';

const reviewInclude = {
  documents: true,
  applicant: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
  agency: { select: { id: true, name: true, city: true } },
  vehicle: {
    select: {
      id: true,
      make: true,
      model: true,
      year: true,
      registrationNumber: true,
      ownerUserId: true,
      agencyId: true,
    },
  },
} satisfies Prisma.VerificationRequestInclude;

type ReviewRow = Prisma.VerificationRequestGetPayload<{ include: typeof reviewInclude }>;

const toReviewDto = (request: ReviewRow) => ({
  ...toVerificationDto(request),
  reviewedById: request.reviewedById,
  applicant: request.applicant,
  agency: request.agency,
  vehicle: request.vehicle,
});

@Injectable()
export class VerificationReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
  ) {}

  // Les dossiers en attente sont servis du plus ancien au plus récent (premier arrivé, premier examiné) ;
  // les dossiers traités, du plus récent au plus ancien.
  async list({ status, kind, limit, cursor }: ReviewListQuery) {
    const oldestFirst = status === 'PENDING';
    const rows = await this.prisma.verificationRequest.findMany({
      where: {
        status,
        ...(kind ? { kind } : {}),
        ...(cursor ? { id: oldestFirst ? { gt: cursor } : { lt: cursor } } : {}),
      },
      orderBy: { id: oldestFirst ? 'asc' : 'desc' },
      take: limit + 1,
      include: reviewInclude,
    });
    const page = rows.slice(0, limit);
    return {
      data: page.map(toReviewDto),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async get(adminId: string, requestId: string, context: RequestContext) {
    const request = await this.prisma.verificationRequest.findUnique({
      where: { id: requestId },
      include: {
        ...reviewInclude,
        documents: {
          include: { file: { select: { storageKey: true, contentType: true, size: true } } },
        },
      },
    });
    if (!request) throw new NotFoundException('Dossier introuvable.');

    const urlExpiresAt = new Date(Date.now() + FILE_POLICY.signedUrlSeconds * 1000);
    const documents = await Promise.all(
      request.documents.map(async ({ role, fileId, file }) => ({
        role,
        fileId,
        contentType: file.contentType,
        size: file.size,
        url: await this.storage.signedUrl(file.storageKey, FILE_POLICY.signedUrlSeconds),
        urlExpiresAt,
      })),
    );
    const ownerIdentityStatus = request.agencyId
      ? await this.ownerIdentityStatus(request.agencyId)
      : null;

    // Consultation de pièces personnelles : tracée à chaque ouverture du dossier.
    await this.audit.record({
      action: 'verification.viewed',
      actorId: adminId,
      targetType: 'verification',
      targetId: request.id,
      ...context,
      metadata: { kind: request.kind, applicantId: request.applicantId },
    });
    return { ...toReviewDto(request), documents, ownerIdentityStatus };
  }

  private async ownerIdentityStatus(agencyId: string) {
    const owner = await this.prisma.agencyMember.findFirst({
      where: { agencyId, role: 'OWNER' },
      select: { userId: true },
    });
    return owner ? (await this.verification.personStatus(owner.userId, 'IDENTITY')).status : 'NONE';
  }
}
