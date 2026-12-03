import { describe, expect, it } from 'vitest';
import {
  type DecisionContext,
  decisionAmounts,
  newDisputeReference,
  openableReasons,
  suggestedDecision,
} from './dispute-rules.js';

const settings = { windowDays: 7, responseHours: 48, decisionDays: 5 };
const DAY = 24 * 3600 * 1000;

const context = (overrides: Partial<DecisionContext> = {}): DecisionContext => ({
  noShow: false,
  totalAmount: 157_500,
  commissionRateBps: 1000,
  depositHeld: 0,
  priceRefunded: 0,
  commissionTaken: 15_750,
  heldPayoutAmount: 0,
  ...overrides,
});

describe('Litiges : ouverture', () => {
  const now = new Date('2026-12-20T12:00:00.000Z');

  it('ouvre pendant la location et 7 jours après sa fin', () => {
    const inProgress = {
      status: 'IN_PROGRESS' as const,
      startsOn: new Date(),
      endsOn: new Date(),
      completedAt: null,
    };
    expect(openableReasons(inProgress, 'RENTER', settings, now)).toEqual({
      reasons: ['VEHICLE_PROBLEM', 'LATE_RETURN', 'OTHER'],
      refusal: null,
    });
    const completed = (daysAgo: number) => ({
      status: 'COMPLETED' as const,
      startsOn: new Date(),
      endsOn: new Date(),
      completedAt: new Date(now.getTime() - daysAgo * DAY),
    });
    expect(openableReasons(completed(6), 'OWNER', settings, now).refusal).toBeNull();
    expect(openableReasons(completed(8), 'OWNER', settings, now).refusal).toMatch(/7 jours/);
  });

  it('réserve l’absence du locataire au loueur, après l’heure du départ', () => {
    const confirmed = (startsOn: string, endsOn = startsOn) => ({
      status: 'CONFIRMED' as const,
      startsOn: new Date(`${startsOn}T00:00:00.000Z`),
      endsOn: new Date(`${endsOn}T00:00:00.000Z`),
      completedAt: null,
    });
    // Départ le 20 décembre à minuit, heure du Bénin (UTC+1) : 19 décembre, 23 h UTC.
    expect(openableReasons(confirmed('2026-12-20'), 'OWNER', settings, now)).toEqual({
      reasons: ['RENTER_NO_SHOW'],
      refusal: null,
    });
    expect(openableReasons(confirmed('2026-12-21'), 'OWNER', settings, now).refusal).toMatch(
      /annulation/,
    );
    expect(openableReasons(confirmed('2026-12-20'), 'RENTER', settings, now).refusal).toMatch(
      /annulation/,
    );
    // Période finie : du 10 au 18 décembre, close le 18 à 23 h UTC.
    expect(
      openableReasons(confirmed('2026-12-10', '2026-12-18'), 'OWNER', settings, now).refusal,
    ).toMatch(/période réservée est passée/);
  });

  it('refuse une réservation qui n’a pas donné lieu à une location', () => {
    for (const status of ['PENDING', 'ACCEPTED', 'CANCELLED', 'DECLINED', 'EXPIRED'] as const) {
      expect(
        openableReasons(
          { status, startsOn: new Date(), endsOn: new Date(), completedAt: null },
          'RENTER',
          settings,
          now,
        ).refusal,
      ).toMatch(/aucun litige/);
    }
  });

  it('donne une référence LIT- et six caractères', () => {
    expect(newDisputeReference()).toMatch(/^LIT-[0-9A-Z]{6}$/);
  });
});

describe('Litiges : décision', () => {
  it('partage la caution conservée entre le loueur et le locataire', () => {
    const result = decisionAmounts(context({ depositHeld: 40_000 }), {
      depositToOwnerAmount: 25_000,
      renterRefundAmount: 0,
    });
    expect(result).toEqual({
      amounts: expect.objectContaining({
        depositToOwnerAmount: 25_000,
        depositToRenterAmount: 15_000,
        renterRefundAmount: 0,
        ownerDebtAmount: 0,
      }),
    });
  });

  it('rend la commission sur la part remboursée et met le reste en dette', () => {
    const result = decisionAmounts(context(), {
      depositToOwnerAmount: 0,
      renterRefundAmount: 52_500,
    });
    expect(result).toEqual({
      amounts: expect.objectContaining({
        renterRefundAmount: 52_500,
        commissionRefundAmount: 5_250,
        payoutReductionAmount: 0,
        ownerDebtAmount: 47_250,
      }),
    });
  });

  it('retire d’abord le remboursement des versements retenus', () => {
    const result = decisionAmounts(context({ heldPayoutAmount: 30_000 }), {
      depositToOwnerAmount: 0,
      renterRefundAmount: 52_500,
    });
    expect(result).toEqual({
      amounts: expect.objectContaining({ payoutReductionAmount: 30_000, ownerDebtAmount: 17_250 }),
    });
  });

  it('ne rend jamais plus de commission qu’il n’en a été pris', () => {
    const result = decisionAmounts(context({ commissionTaken: 1_000 }), {
      depositToOwnerAmount: 0,
      renterRefundAmount: 52_500,
    });
    expect(result).toEqual({
      amounts: expect.objectContaining({ commissionRefundAmount: 1_000, ownerDebtAmount: 51_500 }),
    });
  });

  it('borne la caution et le remboursement', () => {
    expect(
      decisionAmounts(context({ depositHeld: 40_000 }), {
        depositToOwnerAmount: 40_001,
        renterRefundAmount: 0,
      }),
    ).toEqual({ error: expect.stringMatching(/^depositToOwnerAmount: 40000 au plus/) });
    expect(
      decisionAmounts(context({ priceRefunded: 100_000 }), {
        depositToOwnerAmount: 0,
        renterRefundAmount: 57_501,
      }),
    ).toEqual({ error: expect.stringMatching(/^renterRefundAmount: 57500 au plus/) });
  });

  it('pour un locataire absent, verse au loueur le prix non remboursé, commission déduite', () => {
    const noShow = context({ noShow: true, depositHeld: 100_000, commissionTaken: 0 });
    expect(suggestedDecision(noShow)).toEqual({
      depositToOwnerAmount: 0,
      renterRefundAmount: 78_750,
    });
    expect(decisionAmounts(noShow, suggestedDecision(noShow))).toEqual({
      amounts: {
        depositToOwnerAmount: 0,
        depositToRenterAmount: 100_000,
        renterRefundAmount: 78_750,
        commissionRefundAmount: 0,
        payoutReductionAmount: 0,
        ownerDebtAmount: 0,
        ownerPayoutAmount: 70_875,
        ownerPayoutCommission: 7_875,
      },
    });
  });
});
