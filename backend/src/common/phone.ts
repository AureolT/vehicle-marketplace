import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { z } from 'zod';

const SMS_CAPABLE_TYPES = new Set(['MOBILE', 'FIXED_LINE_OR_MOBILE']);

export function normalizePhone(input: string, defaultCountry: CountryCode = 'BJ'): string | null {
  const phone = parsePhoneNumberFromString(input, defaultCountry);
  return phone?.isValid() ? phone.number : null;
}

export function normalizeMobilePhone(
  input: string,
  defaultCountry: CountryCode = 'BJ',
): string | null {
  const phone = parsePhoneNumberFromString(input, defaultCountry);
  if (!phone?.isValid()) return null;
  const type = phone.getType();
  if (!type || !SMS_CAPABLE_TYPES.has(type)) return null;
  return phone.number;
}

export const DIGITS_ONLY = 'le numéro ne doit contenir que des chiffres';
export const hasOnlyPhoneDigits = (value: string) => /^\+?[\d\s]+$/.test(value);

const phoneField = (normalize: (input: string) => string | null, message: string) =>
  z
    .string()
    .trim()
    .max(32)
    .refine(hasOnlyPhoneDigits, DIGITS_ONLY)
    .transform((value, ctx) => {
      const phone = normalize(value);
      if (!phone) {
        ctx.addIssue({ code: 'custom', message });
        return z.NEVER;
      }
      return phone;
    });

export const mobilePhoneSchema = phoneField(normalizeMobilePhone, 'numéro de mobile invalide').meta(
  {
    description: 'Numéro de mobile, au format local béninois ou international',
    example: '+2290197000000',
  },
);

export const phoneNumberSchema = phoneField(normalizePhone, 'numéro de téléphone invalide').meta({
  description: 'Numéro fixe ou mobile, au format local béninois ou international',
  example: '+2290121300000',
});
