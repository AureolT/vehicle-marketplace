import { createHmac, randomBytes } from 'node:crypto';

// Codes d'invitation (CU-BETA-01) : 8 caractères en base 32 de Crockford (40 bits tirés au hasard),
// présentés « DHN-XXXX-XXXX ». La saisie tolère minuscules, espaces, tirets et les confusions O/0, I/L/1.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PREFIX = 'DHN';
const LENGTH = 8;

export function generateInvitationCode(): { code: string; normalized: string } {
  const bytes = randomBytes(5);
  let bits = 0n;
  for (const byte of bytes) bits = (bits << 8n) | BigInt(byte);
  let normalized = '';
  for (let index = LENGTH - 1; index >= 0; index--) {
    normalized += ALPHABET[Number((bits >> BigInt(index * 5)) & 31n)];
  }
  return { code: formatInvitationCode(normalized), normalized };
}

export const formatInvitationCode = (normalized: string) =>
  `${PREFIX}-${normalized.slice(0, 4)}-${normalized.slice(4)}`;

// Forme canonique d'une saisie, ou null si elle ne peut pas être un code.
export function normalizeInvitationCode(input: string): string | null {
  let value = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (value.length === PREFIX.length + LENGTH && value.startsWith(PREFIX)) {
    value = value.slice(PREFIX.length);
  }
  if (value.length !== LENGTH) return null;
  return value.split('').every((char) => ALPHABET.includes(char)) ? value : null;
}

// Empreinte gardée en base : HMAC avec un secret du serveur, pour qu'une copie de la base ne permette
// pas de retrouver les codes en les essayant tous.
export const hashInvitationCode = (secret: string, normalized: string) =>
  createHmac('sha256', secret).update(`invitation:${normalized}`).digest('hex');
