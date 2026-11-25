import { mobilePhoneSchema, normalizeMobilePhone, phoneNumberSchema } from './phone.js';

describe('normalizeMobilePhone', () => {
  it.each([
    ['01 97 00 00 00', '+2290197000000'],
    ['0197000000', '+2290197000000'],
    ['+229 01 97 00 00 00', '+2290197000000'],
    ['+33 6 12 34 56 78', '+33612345678'],
  ])('normalise %s en %s', (input, expected) => {
    expect(normalizeMobilePhone(input)).toBe(expected);
  });

  it.each([['97 00 00 00'], ['123'], ['pas un numéro'], ['+33 1 42 68 53 00']])(
    'refuse %s (invalide ou non mobile)',
    (input) => {
      expect(normalizeMobilePhone(input)).toBeNull();
    },
  );
});

describe('mobilePhoneSchema', () => {
  it('transforme une saisie locale en E.164', () => {
    expect(mobilePhoneSchema.parse(' 01 97 00 00 00 ')).toBe('+2290197000000');
  });

  it('renvoie un message en français pour un numéro invalide', () => {
    const result = mobilePhoneSchema.safeParse('123');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('numéro de mobile invalide');
  });
});

describe('phoneNumberSchema', () => {
  it('accepte un numéro fixe béninois', () => {
    expect(phoneNumberSchema.parse('01 21 30 00 00')).toBe('+2290121300000');
  });

  it('refuse un numéro invalide', () => {
    expect(phoneNumberSchema.safeParse('123').error?.issues[0]?.message).toBe(
      'numéro de téléphone invalide',
    );
  });
});
