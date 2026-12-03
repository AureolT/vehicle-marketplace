import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import type { MobileNetwork } from '../generated/prisma/client.js';

export const NETWORK_LABELS: Record<MobileNetwork, string> = {
  MTN: 'MTN Mobile Money',
  MOOV: 'Moov Money',
  CELTIIS: 'Celtiis Cash',
};

// Numéro masqué pour l'affichage et le journal : indicatif, préfixe et deux derniers chiffres.
export function maskedPhone(phone: string | null): string | null {
  if (!phone) return null;
  const formatted = parsePhoneNumberFromString(phone)?.formatInternational() ?? phone;
  const total = formatted.replace(/\D/g, '').length;
  let position = 0;
  return formatted.replace(/\d/g, (digit) => {
    position++;
    return position > 7 && position <= total - 2 ? '•' : digit;
  });
}

// « sur votre MTN Mobile Money +229 01 97 •• •• 00 »
export const destinationOf = (network: MobileNetwork, phone: string | null) =>
  `sur votre ${NETWORK_LABELS[network]} ${maskedPhone(phone)}`;
