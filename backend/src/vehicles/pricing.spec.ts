import { PricingError, quote, type VehiclePrices } from './pricing.js';

const prices: VehiclePrices = {
  dailyPrice: 25_000,
  weeklyDiscountPercent: 10,
  monthlyDiscountPercent: 25,
  depositAmount: 150_000,
  driverOption: 'BOTH',
  driverDailyPrice: 10_000,
};

describe('prix d’une location', () => {
  it('multiplie le prix par jour, sans réduction en dessous de 7 jours', () => {
    expect(quote(prices, 3, false)).toEqual({
      days: 3,
      rentalAmount: 75_000,
      discountPercent: 0,
      discountAmount: 0,
      driverAmount: 0,
      totalAmount: 75_000,
      depositAmount: 150_000,
    });
  });

  it('applique la réduction de la semaine à partir de 7 jours, puis celle du mois à partir de 28', () => {
    expect(quote(prices, 7, false)).toMatchObject({ discountPercent: 10, totalAmount: 157_500 });
    expect(quote(prices, 27, false).discountPercent).toBe(10);
    expect(quote(prices, 28, false)).toMatchObject({ discountPercent: 25, totalAmount: 525_000 });
  });

  it('reprend la réduction de la semaine quand aucune n’est prévue au mois', () => {
    expect(quote({ ...prices, monthlyDiscountPercent: null }, 30, false).discountPercent).toBe(10);
    expect(
      quote({ ...prices, weeklyDiscountPercent: null, monthlyDiscountPercent: null }, 30, false)
        .discountPercent,
    ).toBe(0);
  });

  it('ajoute le chauffeur sans lui appliquer la réduction', () => {
    expect(quote(prices, 7, true)).toMatchObject({
      rentalAmount: 175_000,
      discountAmount: 17_500,
      driverAmount: 70_000,
      totalAmount: 227_500,
    });
  });

  it('arrondit la réduction au franc inférieur, sans jamais produire de décimales', () => {
    const result = quote({ ...prices, dailyPrice: 12_345, weeklyDiscountPercent: 15 }, 7, false);
    expect(result.discountAmount).toBe(12_962);
    expect(Number.isInteger(result.totalAmount)).toBe(true);
  });

  it('refuse une durée invalide ou une option de chauffeur non proposée', () => {
    expect(() => quote(prices, 0, false)).toThrow(PricingError);
    expect(() => quote(prices, 1.5, false)).toThrow('durée invalide');
    expect(() => quote({ ...prices, driverOption: 'WITHOUT_DRIVER' }, 2, true)).toThrow(
      'ce véhicule se loue sans chauffeur',
    );
    expect(() => quote({ ...prices, driverOption: 'WITH_DRIVER' }, 2, false)).toThrow(
      'ce véhicule se loue avec chauffeur',
    );
  });
});
