import { Injectable, Logger } from '@nestjs/common';
import { shortName } from '../bookings/booking-messages.js';
import { renderContractPdf } from '../contracts/contract-pdf.js';
import { ContractsService } from '../contracts/contracts.service.js';
import { FileStorage } from '../files/file-storage.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ZipEntry } from './zip.js';

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};
const extensionOf = (contentType: string) => EXTENSIONS[contentType] ?? 'bin';
const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);
const RECENT_SESSIONS_DAYS = 90;

const README = `Copie de vos données Dohoun

- donnees.json : tout ce que Dohoun conserve sur vous, lisible avec un éditeur de texte.
- fichiers/ : vos pièces d'identité, permis et documents envoyés, les photos de vos véhicules, les photos
  d'états des lieux que vous avez prises et les pièces jointes de vos messages de litige.
- contrats/ : les contrats de location de vos réservations payées, en PDF.

Les réservations d'une agence appartiennent à l'agence : elles ne figurent pas ici, sauf vos missions de
chauffeur. Des autres personnes, seuls le prénom et l'initiale du nom apparaissent, comme dans
l'application.

Ce lien de téléchargement est valable 7 jours. Pour toute question : répondez à l'e-mail reçu.
`;

interface StoredObject {
  path: string;
  key: string;
}

// Contenu de la copie des données (CU-DON-01) : uniquement ce qui concerne le compte, l'autre partie
// réduite à ce qu'il voit déjà dans l'application.
@Injectable()
export class DataExportBuilder {
  private readonly logger = new Logger(DataExportBuilder.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly contracts: ContractsService,
  ) {}

  async build(userId: string, now = new Date()): Promise<ZipEntry[]> {
    const objects: StoredObject[] = [];
    const data = await this.collect(userId, now, objects);
    const entries: ZipEntry[] = [
      { name: 'LISEZMOI.txt', data: Buffer.from(README, 'utf8') },
      { name: 'donnees.json', data: Buffer.from(JSON.stringify(data, null, 2), 'utf8') },
    ];
    for (const object of objects) {
      const stored = await this.storage.get(object.key);
      if (stored) entries.push({ name: object.path, data: stored.body });
      else this.logger.warn(`Fichier ${object.key} absent du stockage : non joint à la copie`);
    }
    for (const contract of data.contrats) {
      try {
        const view = await this.contracts.view(userId, contract.reservationId);
        entries.push({
          name: `contrats/contrat-${contract.reference}.pdf`,
          data: await renderContractPdf(view),
        });
      } catch (error) {
        this.logger.warn(
          `Contrat ${contract.reference} non joint à la copie : ${(error as Error).message}`,
        );
      }
    }
    return entries;
  }

  private async collect(userId: string, now: Date, objects: StoredObject[]) {
    const prisma = this.prisma;
    const since = new Date(now.getTime() - RECENT_SESSIONS_DAYS * 24 * 3600 * 1000);
    const party = { OR: [{ renterId: userId }, { ownerUserId: userId }] };
    const [
      user,
      identities,
      sessions,
      verifications,
      memberships,
      vehicles,
      bookings,
      missions,
      payments,
      transfers,
      payoutAccounts,
      reviewsWritten,
      reviewsReceived,
      reports,
      disputes,
      notifications,
      optOuts,
    ] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: userId },
        include: { roles: { select: { role: true, grantedAt: true } } },
      }),
      prisma.authIdentity.findMany({ where: { userId } }),
      prisma.session.findMany({
        where: { userId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.verificationRequest.findMany({
        where: { applicantId: userId },
        orderBy: { submittedAt: 'asc' },
        include: { documents: { include: { file: true } }, agency: { select: { name: true } } },
      }),
      prisma.agencyMember.findMany({
        where: { userId },
        include: { agency: { select: { name: true, city: true } } },
      }),
      prisma.vehicle.findMany({
        where: { ownerUserId: userId },
        orderBy: { createdAt: 'asc' },
        include: { photos: { orderBy: { position: 'asc' } }, city: { select: { name: true } } },
      }),
      prisma.booking.findMany({
        where: party,
        orderBy: { createdAt: 'asc' },
        include: {
          vehicle: { select: { make: true, model: true } },
          renter: { select: { firstName: true, lastName: true } },
          ownerUser: { select: { firstName: true, lastName: true } },
          contract: { select: { id: true } },
          inspections: {
            orderBy: { kind: 'asc' },
            include: {
              damages: true,
              remarks: { where: { authorId: userId } },
              files: { where: { uploadedById: userId }, orderBy: { createdAt: 'asc' } },
            },
          },
        },
      }),
      prisma.booking.findMany({
        where: { driverId: userId },
        orderBy: { startsOn: 'asc' },
        select: {
          reference: true,
          startsOn: true,
          endsOn: true,
          status: true,
          vehicle: { select: { make: true, model: true } },
          agency: { select: { name: true } },
        },
      }),
      prisma.payment.findMany({
        where: { renterId: userId },
        orderBy: { createdAt: 'asc' },
        include: { booking: { select: { reference: true } } },
      }),
      prisma.transfer.findMany({
        where: { OR: [{ renterId: userId }, { ownerUserId: userId }] },
        orderBy: { createdAt: 'asc' },
        include: { booking: { select: { reference: true } } },
      }),
      prisma.payoutAccount.findMany({
        where: { ownerUserId: userId },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.review.findMany({
        where: { authorId: userId },
        orderBy: { createdAt: 'asc' },
        include: { booking: { select: { reference: true } } },
      }),
      prisma.review.findMany({
        where: {
          publishedAt: { not: null },
          OR: [
            { side: 'RENTER', booking: { ownerUserId: userId } },
            { side: 'OWNER', booking: { renterId: userId } },
          ],
        },
        orderBy: { publishedAt: 'asc' },
        include: { booking: { select: { reference: true } } },
      }),
      prisma.reviewReport.findMany({
        where: { reporterId: userId },
        include: { review: { select: { booking: { select: { reference: true } } } } },
      }),
      prisma.dispute.findMany({
        where: { booking: party },
        orderBy: { createdAt: 'asc' },
        include: {
          booking: { select: { reference: true } },
          messages: {
            orderBy: { createdAt: 'asc' },
            include: { author: { select: { firstName: true, lastName: true } }, files: true },
          },
        },
      }),
      prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      prisma.emailOptOut.findMany({ where: { userId } }),
    ]);

    const fileRef = (path: string, key: string) => {
      objects.push({ path, key });
      return path;
    };

    return {
      exporteLe: now.toISOString(),
      profil: {
        id: user.id,
        prenom: user.firstName,
        nom: user.lastName,
        email: user.email,
        emailConfirmeLe: user.emailVerifiedAt,
        telephone: user.phone,
        telephoneVerifieLe: user.phoneVerifiedAt,
        pays: user.countryCode,
        langue: user.locale,
        statut: user.status,
        motifDeSuspension: user.suspensionReason,
        roles: user.roles.map((role) => ({ role: role.role, depuis: role.grantedAt })),
        inscritLe: user.createdAt,
        motDePasse: user.passwordHash ? 'défini (conservé chiffré, jamais lisible)' : 'aucun',
      },
      comptesGoogle: identities.map((identity) => ({
        email: identity.email,
        lieLe: identity.createdAt,
      })),
      connexionsRecentes: sessions.map((session) => ({
        ouverteLe: session.createdAt,
        derniereActiviteLe: session.lastUsedAt,
        fermeeLe: session.revokedAt,
        adresseIp: session.ipAddress,
        navigateur: session.userAgent,
      })),
      verifications: verifications.map((request) => ({
        type: request.kind,
        statut: request.status,
        agence: request.agency?.name ?? null,
        document: request.documentType,
        documentValableJusquAu: day(request.documentExpiresOn),
        assuranceValableJusquAu: day(request.insuranceExpiresOn),
        visiteTechniqueValableJusquAu: day(request.inspectionExpiresOn),
        envoyeeLe: request.submittedAt,
        examineeLe: request.reviewedAt,
        motifDeRefus: request.rejectionReason,
        noteDeLExamen: request.reviewerNote,
        fichiers: request.documents.map((document) =>
          fileRef(
            `fichiers/verifications/${request.id}-${document.role.toLowerCase()}.${extensionOf(document.file.contentType)}`,
            document.file.storageKey,
          ),
        ),
      })),
      agences: memberships.map((member) => ({
        agence: member.agency.name,
        ville: member.agency.city,
        role: member.role,
        depuis: member.joinedAt,
      })),
      vehicules: vehicles.map((vehicle) => ({
        id: vehicle.id,
        statut: vehicle.status,
        marque: vehicle.make,
        modele: vehicle.model,
        annee: vehicle.year,
        immatriculation: vehicle.registrationNumber,
        ville: vehicle.city.name,
        quartier: vehicle.district,
        description: vehicle.description,
        prixParJour: vehicle.dailyPrice,
        caution: vehicle.depositAmount,
        creeLe: vehicle.createdAt,
        publieLe: vehicle.publishedAt,
        photos: vehicle.photos.map((photo) =>
          fileRef(
            `fichiers/vehicules/${vehicle.id}-${photo.position}.${extensionOf(photo.contentType)}`,
            photo.storageKey,
          ),
        ),
      })),
      reservations: bookings.map((booking) => {
        const asRenter = booking.renterId === userId;
        return {
          reference: booking.reference,
          role: asRenter ? 'locataire' : 'loueur',
          autrePartie: asRenter
            ? booking.ownerUser
              ? shortName(booking.ownerUser)
              : 'Agence'
            : shortName(booking.renter),
          vehicule: `${booking.vehicle.make} ${booking.vehicle.model}`,
          statut: booking.status,
          du: day(booking.startsOn),
          au: day(booking.endsOn),
          jours: booking.days,
          avecChauffeur: booking.withDriver,
          message: asRenter ? booking.message : null,
          montantTotal: booking.totalAmount,
          caution: booking.depositAmount,
          devise: booking.currency,
          demandeeLe: booking.createdAt,
          repondueLe: booking.respondedAt,
          motifDeRefus: booking.declineReason,
          commentaireDeRefus: asRenter ? null : booking.declineComment,
          annuleeLe: booking.cancelledAt,
          annuleePar: booking.cancelledBy,
          motifDAnnulation: booking.cancelReason,
          payeeLe: booking.paidAt,
          commenceeLe: booking.startedAt,
          termineeLe: booking.completedAt,
          etatsDesLieux: booking.inspections.map((inspection) => ({
            type: inspection.kind,
            statut: inspection.status,
            compteurKm: inspection.odometerKm,
            carburant: inspection.fuelLevel,
            proprete: inspection.cleanliness,
            equipements: inspection.equipment,
            notes: inspection.notes,
            degats: inspection.damages.map((damage) => ({
              zone: damage.area,
              description: damage.description,
            })),
            retenue: inspection.retentionAmount,
            motifDeRetenue: inspection.retentionReason,
            commentaireDeRetenue: inspection.retentionComment,
            commentaireDuLocataire: inspection.renterComment,
            reponse: inspection.answerMethod,
            reponduLe: inspection.answeredAt,
            vosRemarques: inspection.remarks.map((remark) => ({
              type: remark.kind,
              texte: remark.text,
              le: remark.createdAt,
            })),
            vosPhotos: inspection.files.map((file, index) =>
              fileRef(
                `fichiers/etats-des-lieux/${booking.reference}-${inspection.kind.toLowerCase()}-${index + 1}.${extensionOf(file.contentType)}`,
                file.storageKey,
              ),
            ),
          })),
        };
      }),
      missionsDeChauffeur: missions.map((mission) => ({
        reference: mission.reference,
        agence: mission.agency?.name ?? null,
        vehicule: `${mission.vehicle.make} ${mission.vehicle.model}`,
        du: day(mission.startsOn),
        au: day(mission.endsOn),
        statut: mission.status,
      })),
      contrats: bookings
        .filter((booking) => booking.contract)
        .map((booking) => ({ reference: booking.reference, reservationId: booking.id })),
      paiements: payments.map((payment) => ({
        reservation: payment.booking.reference,
        moyen: payment.method,
        reseau: payment.network,
        telephone: payment.phone,
        montant: payment.amount,
        frais: payment.feeAmount,
        statut: payment.status,
        motifDEchec: payment.failureReason,
        le: payment.createdAt,
        termineLe: payment.completedAt,
      })),
      virements: transfers.map((transfer) => ({
        reservation: transfer.booking.reference,
        type: transfer.kind,
        raison: transfer.reason,
        montant: transfer.amount,
        reseau: transfer.network,
        telephone: transfer.phone,
        statut: transfer.status,
        le: transfer.createdAt,
        termineLe: transfer.completedAt,
      })),
      comptesDeVersement: payoutAccounts.map((account) => ({
        reseau: account.network,
        telephone: account.phone,
        titulaire: account.holderName,
        utilisableDepuis: account.usableFrom,
        remplaceLe: account.replacedAt,
      })),
      avisEcrits: reviewsWritten.map((review) => ({
        reservation: review.booking.reference,
        note: review.rating,
        vehicule: review.vehicleRating,
        ponctualite: review.punctualityRating,
        communication: review.communicationRating,
        commentaire: review.comment,
        commentaireModere: review.moderatedComment,
        publieLe: review.publishedAt,
        masqueLe: review.hiddenAt,
      })),
      avisRecus: reviewsReceived.map((review) => ({
        reservation: review.booking.reference,
        note: review.rating,
        commentaire: review.hiddenAt ? null : (review.moderatedComment ?? review.comment),
        publieLe: review.publishedAt,
      })),
      signalementsDAvis: reports.map((report) => ({
        reservation: report.review.booking.reference,
        motif: report.reason,
        commentaire: report.comment,
        le: report.createdAt,
        traiteLe: report.resolvedAt,
      })),
      litiges: disputes.map((dispute) => ({
        reference: dispute.reference,
        reservation: dispute.booking.reference,
        motif: dispute.reason,
        statut: dispute.status,
        description: dispute.description,
        montantConteste: dispute.contestedAmount,
        decision: dispute.decision,
        ouvertLe: dispute.createdAt,
        trancheLe: dispute.resolvedAt,
        retireLe: dispute.withdrawnAt,
        messages: dispute.messages.map((message) => ({
          auteur:
            message.authorId === userId
              ? 'vous'
              : message.authorRole === 'OPERATOR'
                ? 'Dohoun'
                : message.author
                  ? shortName(message.author)
                  : 'Ancien membre',
          texte: message.body,
          le: message.createdAt,
          piecesJointes:
            message.authorId === userId
              ? message.files.map((file, index) =>
                  fileRef(
                    `fichiers/litiges/${dispute.reference}-${message.id}-${index + 1}.${extensionOf(file.contentType)}`,
                    file.storageKey,
                  ),
                )
              : [],
        })),
      })),
      notifications: notifications.map((notification) => ({
        titre: notification.title,
        texte: notification.body,
        le: notification.createdAt,
        lueLe: notification.readAt,
      })),
      emailsFacultatifsCoupes: optOuts.map((optOut) => optOut.family),
    };
  }
}
