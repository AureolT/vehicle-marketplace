// Alphabet GSM 03.38 de base (sans la table d'extension) : un SMS qui s'y tient fait 160 caractères ;
// un seul caractère hors de cet alphabet le fait passer en Unicode, 70 caractères par SMS et donc plus
// de SMS facturés. Nos messages sont en français : les lettres accentuées absentes de l'alphabet
// (ê, ç, î…) et la typographie (« », ’) sont ramenées à leur équivalent le plus proche.
const GSM7 = new Set(
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
);

const REPLACEMENTS: Record<string, string> = {
  â: 'a',
  ê: 'e',
  ë: 'e',
  î: 'i',
  ï: 'i',
  ô: 'o',
  û: 'u',
  ç: 'c',
  À: 'A',
  Â: 'A',
  È: 'E',
  Ê: 'E',
  Ë: 'E',
  Î: 'I',
  Ï: 'I',
  Ô: 'O',
  Ù: 'U',
  Û: 'U',
  '«': '"',
  '»': '"',
  '“': '"',
  '”': '"',
  '‘': "'",
  '’': "'",
  '–': '-',
  '—': '-',
  '…': '...',
  ' ': ' ',
  ' ': ' ',
};

export function toGsm7(message: string): { text: string; unicode: boolean } {
  // Par point de code (drapeau « u ») : un émoji reste entier et fait passer le message en Unicode.
  const text = message.replace(/./gsu, (char) => REPLACEMENTS[char] ?? char);
  let unicode = false;
  for (const char of text) unicode ||= !GSM7.has(char);
  return { text, unicode };
}
