import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { BOOKING_POLICY } from './booking-rules.js';
import {
  bookingEligibilityQuerySchema,
  type BookingEligibilityQuery,
  bookingEligibilitySchema,
  bookingListQuerySchema,
  type BookingListQuery,
  bookingPageSchema,
  bookingSchema,
  createBookingSchema,
  type CreateBooking,
} from './bookings.schemas.js';
import { BookingsService } from './bookings.service.js';

@ApiTags('Réservations')
@ApiCookieAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('eligibility')
  @ApiOperation({
    summary: 'Vérifier si je peux réserver',
    description:
      'Conditions à remplir avant d’envoyer une demande : numéro vérifié, pièce d’identité vérifiée et, si le locataire conduit lui-même, permis vérifié. Sert au récapitulatif de la réservation.',
  })
  @ApiOkResponse({ description: 'Conditions', standardSchema: bookingEligibilitySchema })
  @ApiErrorResponses(400, 401)
  eligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: bookingEligibilityQuerySchema }) query: BookingEligibilityQuery,
  ) {
    return this.bookings.eligibility(user, query);
  }

  @Post()
  @ApiOperation({
    summary: 'Envoyer une demande de réservation',
    description: [
      'Aucun paiement à ce stade. Le prix est calculé et figé par le serveur ; le propriétaire ou l’agence a 24 h pour répondre (jamais au-delà du départ, minuit heure du Bénin le premier jour). Le titulaire et les gérants de l’agence, ou le propriétaire, sont prévenus dans l’application et par e-mail.',
      '404 : annonce introuvable ou non publiée.',
      '403 : propre véhicule (propriétaire ou membre de l’agence), ou conditions manquantes (`code: BOOKING_REQUIREMENTS_MISSING`, `message` liste ce qui manque).',
      '422 : préavis, durées de l’annonce, départ déjà passé, ou option chauffeur non proposée.',
      '409 : prix changé (`BOOKING_PRICE_CHANGED`), dates déjà bloquées (`BOOKING_DATES_UNAVAILABLE`), demande déjà envoyée pour ce véhicule sur des dates qui se chevauchent (`BOOKING_ALREADY_REQUESTED`).',
      `429 : déjà ${BOOKING_POLICY.maxPendingPerRenter} demandes en attente.`,
    ].join('\n\n'),
  })
  @ApiCreatedResponse({ description: 'Demande envoyée', standardSchema: bookingSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 422, 429)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createBookingSchema }) body: CreateBooking,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.bookings.create(user, body, contextOf(request));
  }

  @Get('mine')
  @ApiOperation({
    summary: 'Lister mes réservations',
    description:
      'Réservations du compte connecté en tant que locataire, de la plus récente à la plus ancienne.',
  })
  @ApiOkResponse({ description: 'Page de réservations', standardSchema: bookingPageSchema })
  @ApiErrorResponses(400, 401)
  listMine(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: bookingListQuerySchema }) query: BookingListQuery,
  ) {
    return this.bookings.listMine(user.id, query);
  }

  @Get('mine/:id')
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Consulter une de mes réservations',
    description: 'Réservée au locataire : 404 pour toute autre personne.',
  })
  @ApiOkResponse({ description: 'Réservation', standardSchema: bookingSchema })
  @ApiErrorResponses(400, 401, 404)
  findMine(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.bookings.findMine(user.id, id);
  }
}
