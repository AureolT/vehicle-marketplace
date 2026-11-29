export const TIME_ZONE = 'Africa/Porto-Novo';

// Jours calendaires du pays (UTC+1 au Bénin), au format AAAA-MM-JJ, comme l'API.
export function todayIso(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export const isoDate = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

export function monthDays(year: number, month: number): string[] {
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) => isoDate(year, month, index + 1));
}

// Lundi en premier, comme les calendriers français.
export const leadingBlanks = (year: number, month: number) =>
  (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;

const monthFormat = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

export const monthLabel = (year: number, month: number) =>
  monthFormat.format(new Date(Date.UTC(year, month, 1))).replace(/^./, (c) => c.toUpperCase());

export const dayLabel = (iso: string) => dayFormat.format(new Date(`${iso}T00:00:00.000Z`));

export const inRange = (iso: string, start: string, end: string) => iso >= start && iso <= end;
