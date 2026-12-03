import { shortName } from '../bookings/booking-messages.js';
import type { FileStorage } from '../files/file-storage.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

export const OPEN_STATUSES = ['OPEN', 'IN_REVIEW'] as const;

export const disputeInclude = {
  messages: {
    orderBy: { createdAt: 'asc' },
    include: {
      files: { orderBy: { createdAt: 'asc' } },
      author: { select: { firstName: true, lastName: true } },
    },
  },
} satisfies Prisma.DisputeInclude;

export type DisputeRow = Prisma.DisputeGetPayload<{ include: typeof disputeInclude }>;

// Qui lit le litige : un côté de la réservation, ou l'opératrice.
export type DisputeViewer = { side: 'RENTER' | 'OWNER' | 'OPERATOR'; userId: string };

export const renterDisputeLink = (bookingId: string) => `/compte/reservations/${bookingId}/litige`;
export const managerDisputeLink = (bookingId: string) => `/compte/demandes/${bookingId}/litige`;

const iso = (date: Date | null) => date?.toISOString() ?? null;

export const isOpen = (status: string) => (OPEN_STATUSES as readonly string[]).includes(status);

// Qui a ouvert le litige peut le retirer avant la décision ; le loueur ne retire pas un litige qui
// porte une retenue contestée (seul le locataire l'accepte, en retirant).
export const canWithdraw = (dispute: DisputeRow, side: DisputeViewer['side']) =>
  isOpen(dispute.status) &&
  side === dispute.openedBy &&
  !(side === 'OWNER' && dispute.contestedAmount > 0);

export async function toDisputeView(
  storage: FileStorage,
  dispute: DisputeRow,
  viewer: DisputeViewer,
) {
  const ownerSide = viewer.side !== 'RENTER';
  const decision =
    dispute.status === 'RESOLVED'
      ? {
          text: dispute.decision!,
          depositToOwnerAmount: dispute.depositToOwnerAmount!,
          depositToRenterAmount: dispute.depositToRenterAmount!,
          renterRefundAmount: dispute.renterRefundAmount!,
          commissionRefundAmount: ownerSide ? dispute.commissionRefundAmount : null,
          payoutReductionAmount: ownerSide ? dispute.payoutReductionAmount : null,
          ownerDebtAmount: ownerSide ? dispute.ownerDebtAmount : null,
          ownerPayoutAmount: ownerSide ? dispute.ownerPayoutAmount : null,
          resolvedAt: dispute.resolvedAt!.toISOString(),
        }
      : null;
  return {
    id: dispute.id,
    reference: dispute.reference,
    bookingId: dispute.bookingId,
    reason: dispute.reason,
    status: dispute.status,
    openedBy: dispute.openedBy,
    automatic: dispute.automatic,
    description: dispute.description,
    contestedAmount: dispute.contestedAmount,
    respondBy: dispute.respondBy.toISOString(),
    decideBy: dispute.decideBy.toISOString(),
    respondedAt: iso(dispute.respondedAt),
    reviewStartedAt: iso(dispute.reviewStartedAt),
    withdrawnAt: iso(dispute.withdrawnAt),
    createdAt: dispute.createdAt.toISOString(),
    canWrite: isOpen(dispute.status),
    canWithdraw: canWithdraw(dispute, viewer.side),
    decision,
    messages: await Promise.all(
      dispute.messages.map(async (message) => ({
        id: message.id,
        authorRole: message.authorRole,
        author:
          message.authorRole === 'OPERATOR'
            ? 'Dohoun'
            : message.author
              ? shortName(message.author)
              : 'Compte supprimé',
        mine: message.authorId === viewer.userId,
        body: message.body,
        files: await Promise.all(
          message.files.map(async (file) => ({
            id: file.id,
            contentType: file.contentType,
            url: await storage.signedUrl(file.storageKey, FILE_POLICY.signedUrlSeconds),
          })),
        ),
        createdAt: message.createdAt.toISOString(),
      })),
    ),
  };
}

// Caution encore conservée pour le litige : toute la caution d'une réservation confirmée (locataire
// absent) ; après la location, ce qui n'a été ni rendu ni versé au loueur ; pendant la location, rien
// (le retour la règlera).
export async function depositHeld(
  tx: Prisma.TransactionClient,
  booking: { id: string; status: string; depositAmount: number },
): Promise<number> {
  if (booking.status === 'CONFIRMED') return booking.depositAmount;
  if (booking.status !== 'COMPLETED') return 0;
  const [returned, retained] = await Promise.all([
    tx.transfer.aggregate({
      where: { bookingId: booking.id, kind: 'REFUND', reason: 'DEPOSIT_RETURN' },
      _sum: { amount: true },
    }),
    tx.transfer.aggregate({
      where: { bookingId: booking.id, kind: 'PAYOUT', reason: 'DEPOSIT_RETENTION' },
      _sum: { grossAmount: true },
    }),
  ]);
  return Math.max(
    booking.depositAmount - (returned._sum.amount ?? 0) - (retained._sum.grossAmount ?? 0),
    0,
  );
}

// Échéance d'envoi commune à des versements : la plus tardive.
export const laterOf = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : (a ?? b));

export async function lockBookingRow(tx: Prisma.TransactionClient, bookingId: string) {
  await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
}

export async function lockDisputeRow(tx: Prisma.TransactionClient, disputeId: string) {
  await tx.$queryRaw`SELECT id FROM disputes WHERE id = ${disputeId}::uuid FOR UPDATE`;
}
