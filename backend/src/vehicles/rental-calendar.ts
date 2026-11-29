export const CALENDAR_POLICY = {
  timeZone: 'Africa/Porto-Novo',
  maxUnavailabilityDays: 366,
  maxWindowDays: 186,
} as const;

const DAY_MS = 24 * 3600 * 1000;

// Les dates de location sont des jours calendaires du pays (UTC+1 au Bénin), représentées à minuit UTC
// comme les colonnes « date » de PostgreSQL.
export function localToday(now = new Date(), timeZone: string = CALENDAR_POLICY.timeZone): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return new Date(`${parts}T00:00:00.000Z`);
}

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

// Nombre de jours de location, bornes comprises : du 3 au 5 = 3 jours.
export const rentalDays = (start: Date, end: Date) =>
  Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;

export const toDateOnly = (date: Date) => date.toISOString().slice(0, 10);

export interface RentalSettings {
  minRentalDays: number;
  maxRentalDays: number;
  noticeDays: number;
}

// Règles d'une demande de location sur des dates : préavis, durée minimale et maximale.
export function rentalWindowProblem(
  settings: RentalSettings,
  start: Date,
  end: Date,
  today = localToday(),
): string | null {
  if (end < start) return 'la date de fin précède la date de début';
  const earliest = addDays(today, settings.noticeDays);
  if (start < earliest) {
    return settings.noticeDays === 0
      ? 'la location ne peut pas commencer dans le passé'
      : `la location doit commencer au plus tôt le ${toDateOnly(earliest)} (préavis de ${settings.noticeDays} jour${settings.noticeDays > 1 ? 's' : ''})`;
  }
  const days = rentalDays(start, end);
  if (days < settings.minRentalDays) {
    return `${settings.minRentalDays} jour${settings.minRentalDays > 1 ? 's' : ''} de location au minimum`;
  }
  if (days > settings.maxRentalDays)
    return `${settings.maxRentalDays} jours de location au maximum`;
  return null;
}
