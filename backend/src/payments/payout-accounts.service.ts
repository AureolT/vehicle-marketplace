import { ForbiddenException, Injectable } from '@nestjs/common';
import { OWNER_ONLY, AgencyAccess } from '../agencies/agency-access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { OWNER_ROLE_REQUIRED, PHONE_NOT_VERIFIED } from '../common/http/error-codes.js';
import type { PayoutAccount } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OtpService } from '../otp/otp.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  activeAccount,
  type Beneficiary,
  beneficiaryHolders,
  lockBeneficiary,
  payoutsLink,
} from './beneficiary.js';
import { destinationOf, maskedPhone, NETWORK_LABELS } from './payment-labels.js';
import type { PayoutAccountInput } from './payouts.schemas.js';
import { PayoutsService } from './payouts.service.js';
import { TransfersService } from './transfers.service.js';

const toAccountDto = (account: PayoutAccount, now = new Date()) => ({
  network: account.network,
  phone: maskedPhone(account.phone),
  holderName: account.holderName,
  usableFrom: account.usableFrom,
  pending: account.usableFrom > now,
  createdAt: account.createdAt,
});

// Compte Mobile Money qui reçoit les versements (CU-PAI-04) : titulaire seulement, code SMS envoyé sur
// son numéro vérifié, délai de sécurité après un changement, titulaire prévenu.
@Injectable()
export class PayoutAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AgencyAccess,
    private readonly otp: OtpService,
    private readonly payouts: PayoutsService,
    private readonly transfers: TransfersService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // Le propriétaire particulier, ou le titulaire de l'agence : 403 pour un gérant ou un chauffeur,
  // 404 pour qui n'est pas membre de l'agence.
  async beneficiaryFor(
    user: AuthenticatedUser,
    agencyId: string | undefined,
    { mutation = false } = {},
  ): Promise<Beneficiary> {
    if (agencyId) {
      await this.access.require(agencyId, user.id, { roles: OWNER_ONLY, mutation });
      return { ownerUserId: null, agencyId };
    }
    if (!user.roles.includes('OWNER')) {
      throw new ForbiddenException({
        message: 'Les versements concernent les propriétaires qui proposent un véhicule.',
        code: OWNER_ROLE_REQUIRED,
      });
    }
    return { ownerUserId: user.id, agencyId: null };
  }

  async get(user: AuthenticatedUser, agencyId: string | undefined) {
    const beneficiary = await this.beneficiaryFor(user, agencyId);
    const account = await activeAccount(this.prisma, beneficiary);
    return {
      account: account ? toAccountDto(account) : null,
      holdHours: this.transfers.settings.accountHoldHours,
      codePhone: user.phoneVerified ? maskedPhone(user.phone) : null,
    };
  }

  async requestCode(
    user: AuthenticatedUser,
    agencyId: string | undefined,
    context: RequestContext,
  ) {
    await this.beneficiaryFor(user, agencyId, { mutation: true });
    const phone = this.verifiedPhone(user);
    const { expiresAt } = await this.otp.request({
      channel: 'SMS',
      recipient: phone,
      purpose: 'PAYOUT_ACCOUNT_CHANGE',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    return { message: `Code envoyé au ${maskedPhone(phone)}.`, expiresAt };
  }

  async save(
    user: AuthenticatedUser,
    agencyId: string | undefined,
    input: PayoutAccountInput,
    context: RequestContext,
  ) {
    const beneficiary = await this.beneficiaryFor(user, agencyId, { mutation: true });
    // Le code part sur le numéro vérifié du titulaire, jamais sur le numéro saisi.
    await this.otp.verify({
      channel: 'SMS',
      recipient: this.verifiedPhone(user),
      purpose: 'PAYOUT_ACCOUNT_CHANGE',
      code: input.code,
    });

    const now = new Date();
    const holdMs = this.transfers.settings.accountHoldHours * 3600_000;
    const result = await this.prisma.$transaction(async (tx) => {
      await lockBeneficiary(tx, beneficiary);
      const previous = await activeAccount(tx, beneficiary);
      if (previous) {
        await tx.payoutAccount.update({ where: { id: previous.id }, data: { replacedAt: now } });
      }
      // Un tout premier compte sert tout de suite ; un changement attend le délai de sécurité.
      const account = await tx.payoutAccount.create({
        data: {
          ...beneficiary,
          network: input.network,
          phone: input.phone,
          holderName: input.holderName,
          createdById: user.id,
          usableFrom: previous ? new Date(now.getTime() + holdMs) : now,
        },
      });
      const transferIds = await this.payouts.retarget(tx, beneficiary, account);
      const holders = await beneficiaryHolders(tx, beneficiary);
      const notifications = await Promise.all(
        holders.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'PAYOUT_ACCOUNT_CHANGED',
              title: previous ? 'Compte de versement modifié' : 'Compte de versement ajouté',
              body: `Vos versements arriveront désormais ${destinationOf(account.network, account.phone)} (${account.holderName})${previous ? `, à partir de ${this.transfers.settings.accountHoldHours} h après ce changement` : ''}. Si ce n’est pas vous, changez votre mot de passe et contactez-nous sans attendre.`,
              link: payoutsLink(beneficiary),
            },
            tx,
          ),
        ),
      );
      return { previous, account, transferIds, notificationIds: notifications.map(({ id }) => id) };
    });

    await Promise.all(result.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.transfers.schedule(
      result.transferIds,
      result.account.usableFrom > now ? result.account.usableFrom : null,
    );
    await this.audit.record({
      action: result.previous ? 'payout_account.changed' : 'payout_account.created',
      actorId: user.id,
      targetType: beneficiary.agencyId ? 'agency' : 'user',
      targetId: beneficiary.agencyId ?? beneficiary.ownerUserId!,
      ...context,
      metadata: {
        previous: result.previous
          ? {
              network: result.previous.network,
              phone: maskedPhone(result.previous.phone),
            }
          : null,
        network: result.account.network,
        networkLabel: NETWORK_LABELS[result.account.network],
        phone: maskedPhone(result.account.phone),
        usableFrom: result.account.usableFrom.toISOString(),
        relaunched: result.transferIds.length,
      },
    });
    return toAccountDto(result.account, now);
  }

  private verifiedPhone(user: AuthenticatedUser): string {
    if (!user.phone || !user.phoneVerified) {
      throw new ForbiddenException({
        message: 'Vérifiez votre numéro de téléphone pour recevoir le code.',
        code: PHONE_NOT_VERIFIED,
      });
    }
    return user.phone;
  }
}
