import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import { z } from 'zod';

const SMS_CAPABLE_TYPES = new Set(['MOBILE', 'FIXED_LINE_OR_MOBILE']);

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

export const mobilePhoneSchema = z
  .string()
  .trim()
  .max(32)
  .transform((value, ctx) => {
    const phone = normalizeMobilePhone(value);
    if (!phone) {
      ctx.addIssue({ code: 'custom', message: 'numéro de mobile invalide' });
      return z.NEVER;
    }
    return phone;
  })
  .meta({
    description: 'Numéro de mobile, au format local béninois ou international',
    example: '+2290197000000',
  });
