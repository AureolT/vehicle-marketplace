import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../auth/session.service.js';
import {
  Prisma,
  type VerificationDocument,
  type VerificationDocumentRole,
  type VerificationDocumentType,
  type VerificationKind,
  type VerificationRejectionReason,
  type VerificationRequest,
  type VehicleStatus,
} from '../generated/prisma/client.js';
import { IDENTITY_NOT_VERIFIED } from '../common/http/error-codes.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decisionNotification } from './verification-messages.js';
import { DOCUMENT_RULES, documentProblem, expectedFilePurpose } from './verification.policy.js';

export type PersonKind = Extract<VerificationKind, 'IDENTITY' | 'DRIVER_LICENSE'>;
export type PersonVerificationStatus = 'NONE' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED';

export interface SubmitVerification {
  kind: VerificationKind;
  agencyId?: string;
  vehicleId?: string;
  documentType?: VerificationDocumentType;
  documentExpiresOn?: Date;
  insuranceExpiresOn?: Date;
  inspectionExpiresOn?: Date;
  documents: { role: VerificationDocumentRole; fileId: string }[];
}

export interface Rejection {
  reason: VerificationRejectionReason;
  note?: string;
}

const toDateOnly = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

type RequestWithDocuments = VerificationRequest & { documents: VerificationDocument[] };

export const toVerificationDto = (request: RequestWithDocuments) => ({
  id: request.id,
  kind: request.kind,
  status: request.status,
  agencyId: request.agencyId,
  vehicleId: request.vehicleId,
  documentType: request.documentType,
  documentExpiresOn: toDateOnly(request.documentExpiresOn),
  insuranceExpiresOn: toDateOnly(request.insuranceExpiresOn),
  inspectionExpiresOn: toDateOnly(request.inspectionExpiresOn),
  submittedAt: request.submittedAt,
  reviewedAt: request.reviewedAt,
  rejectionReason: request.rejectionReason,
  reviewerNote: request.reviewerNote,
  documents: request.documents.map(({ role, fileId }) => ({ role, fileId })),
});

const startOfToday = () => new Date(new Date().toISOString().slice(0, 10));

const isStillValid = (request: VerificationRequest) =>
  request.documentExpiresOn === null || request.documentExpiresOn >= startOfToday();

@Injectable()
export class VerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // L'appelant vérifie au préalable que le demandeur a le droit d'agir pour l'agence (titulaire) ou pour
  // le véhicule ; pour un véhicule, il fournit sa transaction afin que l'annonce passe en vérification en même
  // temps que le dossier est créé.
  async submit(
    applicantId: string,
    input: SubmitVerification,
    context: RequestContext,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    this.checkShape(input);
    await this.checkFiles(applicantId, input);
    await this.checkNotAlreadyVerified(applicantId, input);

    let request: RequestWithDocuments;
    try {
      const isPerson = input.kind === 'IDENTITY' || input.kind === 'DRIVER_LICENSE';
      request = await tx.verificationRequest.create({
        data: {
          kind: input.kind,
          applicantId,
          agencyId: input.kind === 'AGENCY' ? input.agencyId : null,
          vehicleId: input.kind === 'VEHICLE' ? input.vehicleId : null,
          documentType: isPerson ? input.documentType : null,
          documentExpiresOn: isPerson ? (input.documentExpiresOn ?? null) : null,
          insuranceExpiresOn: input.kind === 'VEHICLE' ? input.insuranceExpiresOn : null,
          inspectionExpiresOn: input.kind === 'VEHICLE' ? input.inspectionExpiresOn : null,
          documents: { create: input.documents },
        },
        include: { documents: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Un dossier est déjà en cours d’examen.');
      }
      throw error;
    }

    await this.audit.record({
      action: 'verification.submitted',
      actorId: applicantId,
      targetType: 'verification',
      targetId: request.id,
      ...context,
      metadata: {
        kind: request.kind,
        documentType: request.documentType,
        agencyId: request.agencyId,
        vehicleId: request.vehicleId,
      },
    });
    return toVerificationDto(request);
  }

  async approve(reviewerId: string, requestId: string, context: RequestContext) {
    return this.decide(reviewerId, requestId, { status: 'APPROVED' }, context);
  }

  async reject(
    reviewerId: string,
    requestId: string,
    rejection: Rejection,
    context: RequestContext,
  ) {
    const note = rejection.note?.trim() || null;
    if (rejection.reason === 'OTHER' && !note) {
      throw new BadRequestException('note: précisez le motif du refus');
    }
    if (note && note.length > 500) {
      throw new BadRequestException('note: 500 caractères maximum');
    }
    return this.decide(
      reviewerId,
      requestId,
      { status: 'REJECTED', rejectionReason: rejection.reason, reviewerNote: note },
      context,
    );
  }

  async personStatus(userId: string, kind: PersonKind) {
    const requests = await this.prisma.verificationRequest.findMany({
      where: { applicantId: userId, kind },
      orderBy: { submittedAt: 'desc' },
    });
    const verified = requests.find((r) => r.status === 'APPROVED' && isStillValid(r));
    const pending = requests.find((r) => r.status === 'PENDING');
    const latestDecided = requests.find((r) => r.status !== 'PENDING');

    let status: PersonVerificationStatus = 'NONE';
    if (verified) status = 'VERIFIED';
    else if (pending) status = 'PENDING';
    else if (latestDecided?.status === 'REJECTED') status = 'REJECTED';
    else if (latestDecided) status = 'EXPIRED';

    const shown = verified ?? pending ?? latestDecided;
    return {
      status,
      requestId: shown?.id ?? null,
      documentExpiresOn: toDateOnly(shown?.documentExpiresOn ?? null),
      rejectionReason: status === 'REJECTED' ? shown!.rejectionReason : null,
      reviewerNote: status === 'REJECTED' ? shown!.reviewerNote : null,
    };
  }

  async myStatus(userId: string) {
    const [identity, driverLicense] = await Promise.all([
      this.personStatus(userId, 'IDENTITY'),
      this.personStatus(userId, 'DRIVER_LICENSE'),
    ]);
    return { identity, driverLicense };
  }

  async findForApplicant(userId: string, requestId: string) {
    const request = await this.prisma.verificationRequest.findFirst({
      where: { id: requestId, applicantId: userId },
      include: { documents: true },
    });
    if (!request) throw new NotFoundException('Dossier introuvable.');
    return toVerificationDto(request);
  }

  async submitAgency(
    applicantId: string,
    agencyId: string,
    documents: SubmitVerification['documents'],
    context: RequestContext,
  ) {
    return this.submit(applicantId, { kind: 'AGENCY', agencyId, documents }, context);
  }

  async agencyStatus(agencyId: string) {
    const [agency, owner, latest] = await Promise.all([
      this.prisma.agency.findUniqueOrThrow({ where: { id: agencyId }, select: { status: true } }),
      this.prisma.agencyMember.findFirst({
        where: { agencyId, role: 'OWNER' },
        select: { userId: true },
      }),
      this.prisma.verificationRequest.findFirst({
        where: { agencyId, kind: 'AGENCY' },
        orderBy: { submittedAt: 'desc' },
        include: { documents: true },
      }),
    ]);
    const ownerIdentity = owner ? await this.personStatus(owner.userId, 'IDENTITY') : null;
    return {
      agencyStatus: agency.status,
      ownerIdentityStatus: ownerIdentity?.status ?? 'NONE',
      latestRequest: latest ? toVerificationDto(latest) : null,
    };
  }

  async isPersonVerified(userId: string, kind: PersonKind): Promise<boolean> {
    return (await this.personStatus(userId, kind)).status === 'VERIFIED';
  }

  private checkShape(input: SubmitVerification) {
    if (input.kind === 'AGENCY' || input.kind === 'VEHICLE') {
      if (input.kind === 'AGENCY' && !input.agencyId) {
        throw new BadRequestException('agencyId: agence obligatoire');
      }
      if (input.kind === 'VEHICLE' && !input.vehicleId) {
        throw new BadRequestException('vehicleId: véhicule obligatoire');
      }
      if (input.documentType) {
        throw new BadRequestException('documentType: sans objet pour ce dossier');
      }
    } else if (!input.documentType || DOCUMENT_RULES[input.documentType].kind !== input.kind) {
      throw new BadRequestException('documentType: type de pièce non accepté');
    }
    if (input.kind === 'VEHICLE') {
      for (const field of ['insuranceExpiresOn', 'inspectionExpiresOn'] as const) {
        const date = input[field];
        if (!date) throw new BadRequestException(`${field}: date d’expiration obligatoire`);
        if (date < startOfToday()) {
          throw new BadRequestException(
            `${field}: ${field === 'insuranceExpiresOn' ? 'l’assurance est expirée' : 'la visite technique est expirée'}`,
          );
        }
      }
    }
    const problem = documentProblem(
      input.kind === 'AGENCY' || input.kind === 'VEHICLE' ? input.kind : input.documentType!,
      input.documents.map((d) => d.role),
    );
    if (problem) throw new BadRequestException(`documents: ${problem}`);
    if (input.documentExpiresOn && input.documentExpiresOn < startOfToday()) {
      throw new BadRequestException('documentExpiresOn: la pièce est expirée');
    }
  }

  private async checkFiles(applicantId: string, input: SubmitVerification) {
    const files = await this.prisma.storedFile.findMany({
      where: { id: { in: input.documents.map((d) => d.fileId) }, ownerId: applicantId },
      select: { id: true, purpose: true },
    });
    for (const document of input.documents) {
      const file = files.find((f) => f.id === document.fileId);
      if (!file) throw new BadRequestException('documents: fichier introuvable');
      if (file.purpose !== expectedFilePurpose(input.kind, document.role)) {
        throw new BadRequestException(
          `documents: le fichier ${document.role} n’a pas été envoyé pour cet usage`,
        );
      }
    }
  }

  private async checkNotAlreadyVerified(applicantId: string, input: SubmitVerification) {
    if (input.kind === 'AGENCY') {
      const agency = await this.prisma.agency.findUnique({
        where: { id: input.agencyId },
        select: { status: true },
      });
      if (!agency) throw new NotFoundException('Agence introuvable.');
      if (agency.status !== 'PENDING_VERIFICATION') {
        throw new ConflictException('Cette agence a déjà été vérifiée.');
      }
      const identity = await this.personStatus(applicantId, 'IDENTITY');
      if (identity.status !== 'PENDING' && identity.status !== 'VERIFIED') {
        throw new ForbiddenException({
          message: 'Envoyez d’abord votre pièce d’identité de titulaire.',
          code: IDENTITY_NOT_VERIFIED,
        });
      }
    } else if (input.kind !== 'VEHICLE' && (await this.isPersonVerified(applicantId, input.kind))) {
      throw new ConflictException('Cette pièce a déjà été vérifiée.');
    }
  }

  // Première vérification : l'annonce est publiée si les documents sont validés, renvoyée en brouillon sinon.
  // Renouvellement (annonce publiée ou suspendue) : l'annonce garde son statut pendant l'examen ; des
  // documents validés republient une annonce suspendue, des documents refusés ne changent rien.
  private async applyVehicleDecision(
    tx: Prisma.TransactionClient,
    request: VerificationRequest,
    status: 'APPROVED' | 'REJECTED',
  ): Promise<VehicleStatus> {
    const vehicle = await tx.vehicle.findUniqueOrThrow({
      where: { id: request.vehicleId! },
      select: { status: true, publishedAt: true, suspendedByOperator: true },
    });
    const renewal = vehicle.status === 'PUBLISHED' || vehicle.status === 'SUSPENDED';
    if (vehicle.status !== 'IN_REVIEW' && !renewal) {
      throw new ConflictException('L’annonce n’est plus en attente de vérification.');
    }
    if (status === 'APPROVED') {
      const today = startOfToday();
      if (request.insuranceExpiresOn! < today || request.inspectionExpiresOn! < today) {
        throw new ConflictException('Les documents de ce dossier ont expiré depuis leur envoi.');
      }
      // Une suspension décidée par l'opératrice ne se lève pas avec des documents à jour.
      if (vehicle.status !== 'PUBLISHED' && !vehicle.suspendedByOperator) {
        await tx.vehicle.updateMany({
          where: { id: request.vehicleId!, status: vehicle.status },
          data: {
            status: 'PUBLISHED',
            publishedAt: vehicle.publishedAt ?? new Date(),
            suspendedAt: null,
            suspensionReason: null,
          },
        });
      }
    } else if (vehicle.status === 'IN_REVIEW') {
      await tx.vehicle.updateMany({
        where: { id: request.vehicleId!, status: 'IN_REVIEW' },
        data: { status: 'DRAFT' },
      });
    }
    return vehicle.status;
  }

  // La pièce vérifiée est celle du titulaire actuel, même si la titularité a changé depuis l'envoi.
  private async checkOwnerIdentityVerified(agencyId: string) {
    const owner = await this.prisma.agencyMember.findFirst({
      where: { agencyId, role: 'OWNER' },
      select: { userId: true },
    });
    if (!owner || !(await this.isPersonVerified(owner.userId, 'IDENTITY'))) {
      throw new ConflictException('La pièce d’identité du titulaire doit d’abord être validée.');
    }
  }

  private async decide(
    reviewerId: string,
    requestId: string,
    decision: Pick<
      Prisma.VerificationRequestUpdateManyMutationInput,
      'rejectionReason' | 'reviewerNote'
    > & {
      status: 'APPROVED' | 'REJECTED';
    },
    context: RequestContext,
  ) {
    const request = await this.prisma.$transaction(async (tx) => {
      const current = await tx.verificationRequest.findUnique({ where: { id: requestId } });
      if (!current) throw new NotFoundException('Dossier introuvable.');
      if (current.applicantId === reviewerId) {
        throw new ForbiddenException('Vous ne pouvez pas examiner votre propre dossier.');
      }
      // Mise à jour conditionnelle : deux décisions simultanées ne peuvent pas aboutir toutes les deux.
      const { count } = await tx.verificationRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: { ...decision, reviewedById: reviewerId, reviewedAt: new Date() },
      });
      if (count === 0) throw new ConflictException('Ce dossier a déjà été traité.');
      let vehicleStatusBefore: VehicleStatus | null = null;
      if (current.kind === 'VEHICLE') {
        vehicleStatusBefore = await this.applyVehicleDecision(tx, current, decision.status);
      }
      if (current.kind === 'AGENCY' && decision.status === 'APPROVED') {
        await this.checkOwnerIdentityVerified(current.agencyId!);
        await tx.agency.updateMany({
          where: { id: current.agencyId!, status: 'PENDING_VERIFICATION' },
          data: { status: 'VERIFIED' },
        });
      }
      const decided = await tx.verificationRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: {
          documents: true,
          agency: { select: { id: true, name: true } },
          vehicle: { select: { id: true, make: true, model: true } },
        },
      });
      const notification = await this.notifications.record(
        decisionNotification({ ...decided, status: decision.status, vehicleStatusBefore }),
        tx,
      );
      return { ...decided, notificationId: notification.id };
    });

    await this.audit.record({
      action: decision.status === 'APPROVED' ? 'verification.approved' : 'verification.rejected',
      actorId: reviewerId,
      targetType: 'verification',
      targetId: request.id,
      ...context,
      metadata: {
        kind: request.kind,
        applicantId: request.applicantId,
        agencyId: request.agencyId,
        rejectionReason: request.rejectionReason,
      },
    });
    await this.notifications.scheduleEmail(request.notificationId);
    return toVerificationDto(request);
  }
}
