import { randomInt } from 'node:crypto';
import { commissionOf, departureOf } from '../bookings/booking-rules.js';
import type { BookingStatus, DisputeReason } from '../generated/prisma/client.js';

// Litiges (ADMINISTRATION.md, CU-LIT-01 et CU-LIT-02) : règles sans base de données.

export interface DisputeSettings {
  windowDays: number;
  responseHours: number;
  decisionDays: number;
}

const DAY_MS = 24 * 3600 * 1000;
const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export const DISPUTE_POLICY = {
  maxFiles: 5,
  messagesPerHour: 30,
  pageSize: 20,
} as const;

// Motifs qu'une partie choisit ; le désaccord sur la caution naît d'une retenue contestée.
export const PARTY_REASONS = ['VEHICLE_PROBLEM', 'RENTER_NO_SHOW', 'LATE_RETURN', 'OTHER'] as const;
export type PartyReason = (typeof PARTY_REASONS)[number];

export const REASON_LABELS: Record<DisputeReason, string> = {
  DEPOSIT: 'Désaccord sur la caution',
  VEHICLE_PROBLEM: 'Véhicule non conforme ou en panne',
  RENTER_NO_SHOW: 'Locataire absent au départ',
  LATE_RETURN: 'Retard ou véhicule non rendu',
  OTHER: 'Autre problème',
};

export function newDisputeReference(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return `LIT-${code}`;
}

export function disputeDeadlines(now: Date, settings: DisputeSettings) {
  return {
    respondBy: new Date(now.getTime() + settings.responseHours * 3600 * 1000),
    decideBy: new Date(now.getTime() + settings.decisionDays * DAY_MS),
  };
}

export interface OpeningBooking {
  status: BookingStatus;
  startsOn: Date;
  endsOn: Date;
  completedAt: Date | null;
}

// Motifs ouverts à ce côté pour cette réservation, ou la raison du refus (409).
export function openableReasons(
  booking: OpeningBooking,
  side: 'RENTER' | 'OWNER',
  settings: DisputeSettings,
  now: Date,
): { reasons: PartyReason[]; refusal: string | null } {
  const none = (refusal: string) => ({ reasons: [] as PartyReason[], refusal });
  switch (booking.status) {
    case 'CONFIRMED':
      if (side === 'RENTER' || now < departureOf(booking.startsOn)) {
        return none('Avant le départ, un problème se règle par une annulation.');
      }
      // L'absence se signale jusqu'à la fin de la période réservée (minuit après le dernier jour).
      if (now >= departureOf(new Date(booking.endsOn.getTime() + DAY_MS))) {
        return none('La période réservée est passée : l’absence du locataire ne se signale plus.');
      }
      return { reasons: ['RENTER_NO_SHOW'], refusal: null };
    case 'IN_PROGRESS':
      return { reasons: ['VEHICLE_PROBLEM', 'LATE_RETURN', 'OTHER'], refusal: null };
    case 'COMPLETED': {
      const closes = new Date(booking.completedAt!.getTime() + settings.windowDays * DAY_MS);
      if (now > closes) {
        return none(
          `Un litige s’ouvre jusqu’à ${settings.windowDays} jours après la fin de la location.`,
        );
      }
      return { reasons: ['VEHICLE_PROBLEM', 'LATE_RETURN', 'OTHER'], refusal: null };
    }
    default:
      return none('Cette réservation n’a pas donné lieu à une location : aucun litige possible.');
  }
}

// Ce que l'opératrice peut décider, et ce qui reste de la réservation.
export interface DecisionContext {
  // Locataire absent, réservation encore confirmée : le prix n'a pas été versé au loueur.
  noShow: boolean;
  totalAmount: number;
  commissionRateBps: number;
  // Caution encore conservée par Dohoun pour ce litige.
  depositHeld: number;
  // Déjà rendu au locataire sur le prix lors d'un litige précédent.
  priceRefunded: number;
  // Commission prise sur la réservation, moins ce qui a déjà été rendu.
  commissionTaken: number;
  // Versements de la réservation retenus par le litige, pas encore partis.
  heldPayoutAmount: number;
}

export interface DecisionInput {
  depositToOwnerAmount: number;
  renterRefundAmount: number;
}

export interface DecisionAmounts {
  depositToOwnerAmount: number;
  depositToRenterAmount: number;
  renterRefundAmount: number;
  commissionRefundAmount: number;
  payoutReductionAmount: number;
  ownerDebtAmount: number;
  // Locataire absent : versement au loueur (avant frais), commission déduite.
  ownerPayoutAmount: number;
  ownerPayoutCommission: number;
}

export const maxRenterRefund = (context: DecisionContext) =>
  Math.max(context.totalAmount - context.priceRefunded, 0);

// Proposition par défaut : pour un locataire absent, la règle de l'annulation tardive (la moitié du
// prix retenue, la caution rendue) ; sinon, rien n'est retenu ni remboursé tant qu'elle n'a pas choisi.
export function suggestedDecision(context: DecisionContext): DecisionInput {
  if (context.noShow) {
    return {
      depositToOwnerAmount: 0,
      renterRefundAmount: context.totalAmount - Math.floor(context.totalAmount / 2),
    };
  }
  return { depositToOwnerAmount: 0, renterRefundAmount: 0 };
}

// Montants d'une décision, ou le champ refusé. Pour un remboursement sur un prix déjà versé, Dohoun
// rend sa commission sur cette part ; le reste est retiré des versements retenus, puis devient une
// dette du loueur, retenue sur ses versements suivants.
export function decisionAmounts(
  context: DecisionContext,
  input: DecisionInput,
): { amounts: DecisionAmounts } | { error: string } {
  if (input.depositToOwnerAmount > context.depositHeld) {
    return {
      error: `depositToOwnerAmount: ${context.depositHeld} au plus (caution encore conservée)`,
    };
  }
  const maxRefund = maxRenterRefund(context);
  if (input.renterRefundAmount > maxRefund) {
    return {
      error: `renterRefundAmount: ${maxRefund} au plus (prix payé, moins ce qui est rendu)`,
    };
  }
  const depositToRenterAmount = context.depositHeld - input.depositToOwnerAmount;
  if (context.noShow) {
    const ownerGross = context.totalAmount - input.renterRefundAmount;
    const ownerPayoutCommission = commissionOf(ownerGross, context.commissionRateBps);
    return {
      amounts: {
        depositToOwnerAmount: input.depositToOwnerAmount,
        depositToRenterAmount,
        renterRefundAmount: input.renterRefundAmount,
        commissionRefundAmount: 0,
        payoutReductionAmount: 0,
        ownerDebtAmount: 0,
        ownerPayoutAmount: ownerGross - ownerPayoutCommission,
        ownerPayoutCommission,
      },
    };
  }
  const commissionRefundAmount = Math.min(
    commissionOf(input.renterRefundAmount, context.commissionRateBps),
    context.commissionTaken,
  );
  const ownerShare = input.renterRefundAmount - commissionRefundAmount;
  const payoutReductionAmount = Math.min(ownerShare, context.heldPayoutAmount);
  return {
    amounts: {
      depositToOwnerAmount: input.depositToOwnerAmount,
      depositToRenterAmount,
      renterRefundAmount: input.renterRefundAmount,
      commissionRefundAmount,
      payoutReductionAmount,
      ownerDebtAmount: ownerShare - payoutReductionAmount,
      ownerPayoutAmount: 0,
      ownerPayoutCommission: 0,
    },
  };
}
