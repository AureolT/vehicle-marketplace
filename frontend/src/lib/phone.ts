import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

// « +229 01 97 55 00 00 » pour un numéro enregistré en E.164.
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
