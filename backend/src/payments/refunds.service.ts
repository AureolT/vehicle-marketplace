import { randomUUID } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { PHONE_NOT_VERIFIED, REFUND_NOTHING_TO_FIX } from '../common/http/error-codes.js';
import type { MobileNetwork, Transfer } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { maskedPhone } from './payment-labels.js';
import { transferFailureMessage, TransfersService } from './transfers.service.js';

const toRefundDto = (transfer: Transfer) => ({
  id: transfer.id,
  reason: transfer.reason,
  status: transfer.status,
  amount: transfer.amount,
  part: transfer.part,
  network: transfer.network,
  phone: maskedPhone(transfer.phone),
  waitingFor: transfer.waitingFor,
  failure:
    transfer.status === 'ACTION_REQUIRED' ? transferFailureMessage(transfer.failureReason) : null,
  createdAt: transfer.createdAt,
  completedAt: transfer.completedAt,
});

// Remboursements vus par le locataire, et choix du réseau quand il le faut (CU-PAI-02, variante E et
// refus définitif).
@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transfers: TransfersService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: string, bookingId: string) {
    await this.mine(userId, bookingId);
    const refunds = await this.prisma.transfer.findMany({
      where: { bookingId, renterId: userId, kind: 'REFUND' },
      orderBy: [{ createdAt: 'asc' }, { part: 'asc' }],
    });
    return refunds.map(toRefundDto);
  }

  // Le remboursement part vers le numéro vérifié du compte, sur le réseau choisi : jamais vers un
  // numéro saisi sans vérification.
  async chooseNetwork(
    user: AuthenticatedUser,
    bookingId: string,
    network: MobileNetwork,
    context: RequestContext,
  ) {
    await this.mine(user.id, bookingId);
    if (!user.phone || !user.phoneVerified) {
      throw new ConflictException({
        message:
          'Vérifiez d’abord votre numéro de téléphone : le remboursement part vers ce numéro.',
        code: PHONE_NOT_VERIFIED,
      });
    }
    const ids = await this.prisma.$transaction(async (tx) => {
      const blocked = await tx.transfer.findMany({
        where: {
          bookingId,
          renterId: user.id,
          kind: 'REFUND',
          status: { in: ['WAITING', 'ACTION_REQUIRED'] },
        },
        select: { id: true, status: true },
      });
      const updated: string[] = [];
      for (const transfer of blocked) {
        const { count } = await tx.transfer.updateMany({
          where: { id: transfer.id, status: transfer.status },
          data: {
            status: 'READY',
            network,
            phone: user.phone,
            attempts: 0,
            waitingFor: null,
            failureReason: null,
            nextAttemptAt: null,
            providerReference: null,
            idempotencyKey: randomUUID(),
          },
        });
        if (count > 0) updated.push(transfer.id);
      }
      return updated;
    });
    if (ids.length === 0) {
      throw new ConflictException({
        message: 'Aucun remboursement n’attend de réseau pour cette réservation.',
        code: REFUND_NOTHING_TO_FIX,
      });
    }
    await this.audit.record({
      action: 'refund.destination_changed',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { network, phone: maskedPhone(user.phone), transferIds: ids },
    });
    await this.transfers.schedule(ids);
    return this.list(user.id, bookingId);
  }

  private async mine(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, renterId: userId },
      select: { id: true },
    });
    if (!booking) throw new NotFoundException('Réservation introuvable.');
  }
}
