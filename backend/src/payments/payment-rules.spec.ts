import {
  feeOf,
  paymentAmounts,
  payoutAmounts,
  splitAmount,
  unexpectedAmount,
} from './payment-rules.js';

const booking = { totalAmount: 157_500, depositAmount: 100_000 };

describe('Règles des paiements', () => {
  it('arrondit les frais au franc supérieur', () => {
    expect(feeOf(141_750, 150)).toBe(2127);
    expect(feeOf(200, 150)).toBe(3);
    expect(feeOf(1000, 0)).toBe(0);
  });

  it('ne fait pas payer les frais Mobile Money au locataire au lancement', () => {
    expect(
      paymentAmounts(booking, 'MOBILE_MONEY', {
        paymentFeesPaidBy: 'PLATFORM',
        mobileMoneyFeeBps: 150,
      }),
    ).toEqual({
      rentalAmount: 157_500,
      depositAmount: 100_000,
      feeAmount: 3863,
      feeRateBps: 150,
      feesPaidBy: 'PLATFORM',
      amount: 257_500,
    });
  });

  it('ajoute les frais Mobile Money quand le réglage les met à la charge du locataire', () => {
    expect(
      paymentAmounts(booking, 'MOBILE_MONEY', {
        paymentFeesPaidBy: 'RENTER',
        mobileMoneyFeeBps: 150,
      }).amount,
    ).toBe(261_363);
  });

  it('laisse FeexPay ajouter les frais de carte', () => {
    expect(
      paymentAmounts(booking, 'CARD', { paymentFeesPaidBy: 'PLATFORM', mobileMoneyFeeBps: 150 }),
    ).toMatchObject({ amount: 257_500, feeAmount: 0, feesPaidBy: 'RENTER' });
  });

  it('calcule le versement selon qui paie les frais du virement (CU-PAI-03)', () => {
    const input = { grossAmount: 157_500, commissionAmount: 15_750, debtAmount: 0 };
    expect(payoutAmounts(input, { payoutFeesPaidBy: 'PLATFORM', payoutFeeBps: 150 })).toEqual({
      grossAmount: 157_500,
      commissionAmount: 15_750,
      withheldAmount: 0,
      feeAmount: 2127,
      feeRateBps: 150,
      feesPaidBy: 'PLATFORM',
      amount: 141_750,
    });
    expect(
      payoutAmounts(input, { payoutFeesPaidBy: 'BENEFICIARY', payoutFeeBps: 150 }).amount,
    ).toBe(139_623);
  });

  it('retient une dette sans produire de versement négatif', () => {
    const settings = { payoutFeesPaidBy: 'PLATFORM' as const, payoutFeeBps: 150 };
    expect(
      payoutAmounts({ grossAmount: 78_750, commissionAmount: 7875, debtAmount: 20_000 }, settings),
    ).toMatchObject({ withheldAmount: 20_000, amount: 50_875 });
    expect(
      payoutAmounts({ grossAmount: 78_750, commissionAmount: 7875, debtAmount: 90_000 }, settings),
    ).toMatchObject({ withheldAmount: 70_875, amount: 0, feeAmount: 0 });
  });

  it('découpe un virement au-dessus du plafond en parts presque égales', () => {
    expect(splitAmount(900_000, 1_000_000)).toEqual([900_000]);
    expect(splitAmount(2_500_001, 1_000_000)).toEqual([833_334, 833_334, 833_333]);
    expect(splitAmount(2_000_000, 1_000_000)).toEqual([1_000_000, 1_000_000]);
  });
});

describe('Montant reçu (CU-PAI-01, erreur 7)', () => {
  const result = (amount: number | null, currency: string | null = null) => ({
    reference: 'r',
    status: 'SUCCEEDED' as const,
    reason: null,
    amount,
    currency,
  });

  it('accepte le montant attendu, ou un état sans montant', () => {
    const payment = { amount: 257_500, method: 'MOBILE_MONEY' as const };
    expect(unexpectedAmount(payment, result(257_500))).toBeNull();
    expect(unexpectedAmount(payment, result(257_500, 'XOF'))).toBeNull();
    expect(unexpectedAmount(payment, result(null))).toBeNull();
    expect(
      unexpectedAmount(payment, { reference: 'r', status: 'SUCCEEDED', reason: null }),
    ).toBeNull();
  });

  it('met de côté un autre montant ou une autre devise', () => {
    const payment = { amount: 257_500, method: 'MOBILE_MONEY' as const };
    expect(unexpectedAmount(payment, result(257_000))).toEqual({
      amount: 257_000,
      currency: 'XOF',
    });
    expect(unexpectedAmount(payment, result(257_600))).toEqual({
      amount: 257_600,
      currency: 'XOF',
    });
    expect(unexpectedAmount(payment, result(257_500, 'EUR'))).toEqual({
      amount: 257_500,
      currency: 'EUR',
    });
  });

  it('accepte par carte un montant plus élevé (frais de la carte), jamais un montant inférieur', () => {
    const payment = { amount: 257_500, method: 'CARD' as const };
    expect(unexpectedAmount(payment, result(266_513))).toBeNull();
    expect(unexpectedAmount(payment, result(250_000))).toEqual({
      amount: 250_000,
      currency: 'XOF',
    });
  });
});
