import { z } from 'zod';

const isoDay = (description: string) =>
  z.iso.date('date au format AAAA-MM-JJ attendue').meta({ description, example: '2026-12-24' });

export const createUnavailabilitySchema = z
  .object({
    startsOn: isoDay('Premier jour indisponible'),
    endsOn: isoDay('Dernier jour indisponible (compris)'),
    note: z
      .string()
      .trim()
      .max(200, '200 caractères maximum')
      .optional()
      .meta({ description: 'Note pour soi (jamais affichée aux locataires)', example: 'Révision' }),
  })
  .meta({ id: 'CreateUnavailabilityRequest' });

export const unavailabilitySchema = z
  .object({
    id: z.uuid(),
    startsOn: z.iso.date(),
    endsOn: z.iso.date(),
    note: z.string().nullable(),
    bookingId: z.uuid().nullable().meta({
      description:
        'Réservation acceptée qui bloque ces dates ; null pour une période saisie à la main',
    }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'VehicleUnavailability' });

export const unavailabilityListSchema = z
  .array(unavailabilitySchema)
  .meta({ id: 'VehicleUnavailabilityList' });

export const calendarWindowQuerySchema = z.object({
  from: isoDay('Début de la période consultée ; aujourd’hui par défaut').optional(),
  to: isoDay('Fin de la période consultée ; 6 mois au plus après le début').optional(),
});

export const availabilitySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    earliestStart: z.iso
      .date()
      .meta({ description: 'Premier jour où une location peut commencer (préavis compris)' }),
    minRentalDays: z.int(),
    maxRentalDays: z.int(),
    noticeDays: z.int(),
    unavailable: z
      .array(z.object({ startsOn: z.iso.date(), endsOn: z.iso.date() }))
      .meta({ description: 'Périodes indisponibles dans la période consultée, sans leur motif' }),
  })
  .meta({ id: 'VehicleAvailability' });

export type CreateUnavailability = z.output<typeof createUnavailabilitySchema>;
export type CalendarWindowQuery = z.output<typeof calendarWindowQuerySchema>;
