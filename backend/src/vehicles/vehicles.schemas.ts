import { z } from 'zod';
import { citySchema } from '../cities/cities.schemas.js';
import { normalizeRegistration } from './vehicle-status.js';

const text = (min: number, max: number, example: string) =>
  z
    .string()
    .trim()
    .min(min, `${min} caractères minimum`)
    .max(max, `${max} caractères maximum`)
    .meta({ example });

const amount = (min: number, max: number, description: string, example: number) =>
  z
    .number()
    .int('montant en francs CFA entiers attendu')
    .min(min, `${min} FCFA minimum`)
    .max(max, `${max} FCFA maximum`)
    .meta({ description, example });

const percent = z
  .number()
  .int('pourcentage entier attendu')
  .min(0, '0 % minimum')
  .max(90, '90 % maximum');

export const vehicleCategorySchema = z
  .enum(['CITY_CAR', 'SEDAN', 'SUV', 'FOUR_BY_FOUR', 'PICKUP', 'MINIBUS', 'VAN'])
  .meta({
    description:
      'CITY_CAR : citadine ; SEDAN : berline ; SUV ; FOUR_BY_FOUR : 4×4 ; PICKUP : pick-up ; MINIBUS : minibus ; VAN : utilitaire',
  });

export const driverOptionSchema = z.enum(['WITHOUT_DRIVER', 'WITH_DRIVER', 'BOTH']).meta({
  description:
    'WITHOUT_DRIVER : sans chauffeur ; WITH_DRIVER : avec chauffeur uniquement ; BOTH : au choix du locataire',
});

export const vehicleStatusSchema = z
  .enum(['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUSPENDED', 'ARCHIVED'])
  .meta({
    description:
      'DRAFT : brouillon ; IN_REVIEW : en vérification ; PUBLISHED : publiée ; SUSPENDED : suspendue ; ARCHIVED : archivée',
  });

const registrationSchema = z
  .string()
  .transform(normalizeRegistration)
  .pipe(
    z
      .string()
      .regex(
        /^[A-Z0-9][A-Z0-9 -]{2,18}[A-Z0-9]$/,
        'immatriculation invalide (lettres, chiffres, espaces ou tirets)',
      ),
  )
  .meta({ description: 'Privée : jamais affichée sur l’annonce publique', example: 'AB 1234 RB' });

const vehicleFields = {
  category: vehicleCategorySchema,
  make: text(2, 40, 'Toyota'),
  model: text(1, 60, 'RAV4'),
  year: z
    .number()
    .int('année invalide')
    .min(1980, 'année 1980 minimum')
    .max(new Date().getUTCFullYear() + 1, 'année invalide')
    .meta({ example: 2019 }),
  transmission: z
    .enum(['MANUAL', 'AUTOMATIC'])
    .meta({ description: 'MANUAL : manuelle ; AUTOMATIC : automatique' }),
  fuel: z
    .enum(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC'])
    .meta({ description: 'PETROL : essence ; DIESEL ; HYBRID : hybride ; ELECTRIC : électrique' }),
  seats: z
    .number()
    .int()
    .min(1, '1 place minimum')
    .max(60, '60 places maximum')
    .meta({ example: 5 }),
  airConditioning: z.boolean(),
  color: text(2, 30, 'Gris'),
  description: text(
    0,
    2000,
    'Entretenu chez le concessionnaire, idéal pour les trajets vers Parakou.',
  )
    .nullable()
    .optional(),
  registrationNumber: registrationSchema,
  cityId: z
    .uuid('choisissez une ville de la liste')
    .meta({ description: 'Ville de la liste `GET /cities`' }),
  district: text(2, 80, 'Fidjrossè').meta({ description: 'Quartier, affiché sur l’annonce' }),
  dailyPrice: amount(1000, 5_000_000, 'Prix par jour', 35000),
  weeklyDiscountPercent: percent
    .nullable()
    .optional()
    .meta({ description: 'Réduction à partir de 7 jours' }),
  monthlyDiscountPercent: percent
    .nullable()
    .optional()
    .meta({ description: 'Réduction à partir de 28 jours' }),
  depositAmount: amount(0, 50_000_000, 'Caution, jamais incluse dans le prix', 200000),
  dailyMileageLimitKm: z
    .number()
    .int()
    .min(50, '50 km minimum')
    .max(2000, '2 000 km maximum')
    .nullable()
    .optional()
    .meta({ description: 'Plafond par jour ; vide : kilométrage illimité' }),
  driverOption: driverOptionSchema,
  minRentalDays: z
    .number()
    .int()
    .min(1, '1 jour minimum')
    .max(90, '90 jours maximum')
    .optional()
    .meta({ description: 'Durée minimale d’une location, en jours (1 par défaut)', example: 1 }),
  maxRentalDays: z
    .number()
    .int()
    .min(1, '1 jour minimum')
    .max(90, '90 jours maximum')
    .optional()
    .meta({ description: 'Durée maximale d’une location, en jours (30 par défaut)', example: 30 }),
  noticeDays: z
    .number()
    .int()
    .min(0, '0 jour minimum')
    .max(30, '30 jours maximum')
    .optional()
    .meta({
      description:
        'Préavis : nombre de jours entre la demande et le début de la location (1 par défaut)',
      example: 1,
    }),
  driverDailyPrice: amount(
    1000,
    1_000_000,
    'Supplément chauffeur par jour, obligatoire dès que le chauffeur est proposé',
    10000,
  )
    .nullable()
    .optional(),
};

export const createVehicleSchema = z
  .object({
    ...vehicleFields,
    agencyId: z.uuid('identifiant invalide').optional().meta({
      description: 'Agence propriétaire ; absent : véhicule du compte connecté (rôle propriétaire)',
    }),
  })
  .meta({ id: 'CreateVehicleRequest' });

export const updateVehicleSchema = z.object(vehicleFields).partial().meta({
  id: 'UpdateVehicleRequest',
  description:
    'Seuls les champs envoyés changent. Modifier l’immatriculation d’une annonce publiée ou suspendue la renvoie en brouillon : elle doit être renvoyée avec des documents à jour.',
});

export const vehicleSchema = z
  .object({
    id: z.uuid(),
    ownerUserId: z.uuid().nullable(),
    agencyId: z.uuid().nullable(),
    status: vehicleStatusSchema,
    category: vehicleCategorySchema,
    make: z.string(),
    model: z.string(),
    year: z.int(),
    transmission: z.enum(['MANUAL', 'AUTOMATIC']),
    fuel: z.enum(['PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC']),
    seats: z.int(),
    airConditioning: z.boolean(),
    color: z.string(),
    description: z.string().nullable(),
    registrationNumber: z.string(),
    countryCode: z.string(),
    cityId: z.uuid(),
    city: citySchema,
    district: z.string(),
    currency: z.string().meta({ example: 'XOF' }),
    dailyPrice: z.int(),
    weeklyDiscountPercent: z.int().nullable(),
    monthlyDiscountPercent: z.int().nullable(),
    depositAmount: z.int(),
    dailyMileageLimitKm: z.int().nullable(),
    driverOption: driverOptionSchema,
    driverDailyPrice: z.int().nullable(),
    minRentalDays: z.int(),
    maxRentalDays: z.int(),
    noticeDays: z.int(),
    photoCount: z.int(),
    publishedAt: z.iso.datetime().nullable(),
    suspendedAt: z.iso.datetime().nullable(),
    suspensionReason: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({
    id: 'Vehicle',
    description: 'Annonce vue par ses gestionnaires (immatriculation comprise)',
  });

export const vehicleListSchema = z.array(vehicleSchema).meta({ id: 'VehicleList' });

export type CreateVehicle = z.output<typeof createVehicleSchema>;
export type UpdateVehicle = z.output<typeof updateVehicleSchema>;

const expiryDate = (description: string) =>
  z.iso.date('date au format AAAA-MM-JJ attendue').meta({ description, example: '2027-06-30' });

export const submitVehicleSchema = z
  .object({
    insuranceExpiresOn: expiryDate('Fin de validité de l’assurance'),
    inspectionExpiresOn: expiryDate('Fin de validité de la visite technique'),
    documents: z
      .array(
        z.object({
          role: z
            .enum([
              'REGISTRATION_CERTIFICATE',
              'INSURANCE',
              'TECHNICAL_INSPECTION',
              'POWER_OF_ATTORNEY',
            ])
            .meta({
              description:
                'REGISTRATION_CERTIFICATE : carte grise ; INSURANCE : attestation d’assurance ; TECHNICAL_INSPECTION : visite technique ; POWER_OF_ATTORNEY : procuration, si la carte grise est à un autre nom',
            }),
          fileId: z.uuid('identifiant de fichier invalide').meta({
            description: 'Fichier envoyé au préalable par `POST /files` (usage VEHICLE_DOCUMENT)',
          }),
        }),
      )
      .min(1)
      .max(4),
  })
  .meta({ id: 'SubmitVehicleRequest' });

export type SubmitVehicle = z.output<typeof submitVehicleSchema>;

export const vehicleDocumentsSchema = z
  .object({
    insuranceExpiresOn: z.iso
      .date()
      .nullable()
      .meta({ description: 'Fin de validité de l’assurance en vigueur (dernier dossier validé)' }),
    inspectionExpiresOn: z.iso
      .date()
      .nullable()
      .meta({ description: 'Fin de validité de la visite technique en vigueur' }),
    approvedAt: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Date de validation de ces documents' }),
    pendingRequest: z
      .object({ id: z.uuid(), submittedAt: z.iso.datetime() })
      .nullable()
      .meta({ description: 'Documents envoyés et en attente d’examen' }),
  })
  .meta({ id: 'VehicleDocuments' });
