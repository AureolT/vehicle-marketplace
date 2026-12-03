import {
  canonicalJson,
  contractClauses,
  contractFingerprint,
  type ContractInput,
} from './contract-content.js';

const input: ContractInput = {
  reference: 'DH-7K3M9QX2',
  owner: { kind: 'OWNER', firstName: 'Koffi', lastName: 'Mensah', identityVerified: true },
  ownerAcceptedBy: null,
  renter: {
    firstName: 'Rodrigue',
    lastName: 'Agossou',
    identityVerified: true,
    driverLicenseVerified: true,
  },
  vehicle: {
    make: 'Toyota',
    model: 'RAV4',
    year: 2020,
    color: 'Gris',
    registrationNumber: 'RB 4827 BJ',
    city: 'Cotonou',
    district: 'Cadjèhoun',
  },
  startsOn: '2026-12-12',
  endsOn: '2026-12-18',
  days: 7,
  withDriver: false,
  dailyMileageLimitKm: null,
  price: {
    currency: 'XOF',
    dailyPrice: 25_000,
    baseAmount: 175_000,
    discountPercent: 10,
    discountAmount: 17_500,
    driverAmount: 0,
    totalAmount: 157_500,
    depositAmount: 100_000,
    commissionRateBps: 1000,
  },
  ownerAcceptedAt: null,
  renterAcceptedAt: null,
};

describe('Contenu du contrat', () => {
  it('calcule une empreinte qui ne dépend pas de l’ordre des clés', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }], e: undefined })).toBe(
      '{"a":[{"c":null,"d":2}],"b":1}',
    );
    expect(contractFingerprint({ b: 1, a: 2 })).toBe(contractFingerprint({ a: 2, b: 1 }));
    expect(contractFingerprint({ a: 2 })).not.toBe(contractFingerprint({ a: 3 }));
  });

  it('adapte les clauses au kilométrage et au chauffeur', () => {
    const [usage, mileage] = contractClauses(input);
    expect(usage.text).toMatch(/Le locataire conduit lui-même/);
    expect(mileage.text).toMatch(/^Kilométrage illimité\./);
    const limited = contractClauses({ ...input, withDriver: true, dailyMileageLimitKm: 200 });
    expect(limited[0].text).toMatch(
      /^Le véhicule est conduit par un chauffeur du propriétaire\. .*accord écrit du propriétaire\.$/,
    );
    expect(contractClauses(input)[5].text).toMatch(/signalé sans délai au propriétaire/);
    expect(limited[1].text).toMatch(/200 km inclus par jour, soit 1\s400 km/);
  });
});
