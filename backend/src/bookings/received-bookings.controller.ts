import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { type OwnerCancel, ownerCancelSchema } from './bookings.schemas.js';
import {
  type DeclineBooking,
  declineBookingSchema,
  receivedBookingPageSchema,
  type ReceivedBookingQuery,
  receivedBookingQuerySchema,
  receivedBookingSchema,
} from './received-bookings.schemas.js';
import { ReceivedBookingsService } from './received-bookings.service.js';

const MANAGERS =
  'Réservé au propriétaire du véhicule, ou au titulaire et aux gérants de l’agence (404 pour toute autre personne, y compris un chauffeur).';

const BookingIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant de la demande', format: 'uuid' });

@ApiTags('Réservations')
@ApiCookieAuth()
@Controller('bookings/received')
export class ReceivedBookingsController {
  constructor(private readonly received: ReceivedBookingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les demandes reçues',
    description: `${MANAGERS} Véhicules du compte et de ses agences ; avec \`agencyId\`, une seule agence (404 si le compte n’en est ni titulaire ni gérant). 20 par page.`,
  })
  @ApiOkResponse({ description: 'Page de demandes', standardSchema: receivedBookingPageSchema })
  @ApiErrorResponses(400, 401, 404)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: receivedBookingQuerySchema }) query: ReceivedBookingQuery,
  ) {
    return this.received.list(user.id, query);
  }

  @Get(':id')
  @BookingIdParam()
  @ApiOperation({
    summary: 'Consulter une demande reçue',
    description: `${MANAGERS} Locataire (vérifications, ancienneté, locations terminées), prix, commission et montant versé au départ.`,
  })
  @ApiOkResponse({ description: 'Demande', standardSchema: receivedBookingSchema })
  @ApiErrorResponses(400, 401, 404)
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.received.detail(user.id, id);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @BookingIdParam()
  @ApiOperation({
    summary: 'Accepter une demande',
    description: [
      `${MANAGERS} 403 si l’agence est suspendue.`,
      'Bloque les dates, ouvre au locataire un délai de paiement de 12 h (jamais au-delà du départ) et refuse automatiquement les autres demandes en attente qui chevauchent ces dates (motif « Véhicule indisponible »). Locataires prévenus dans l’application et par e-mail.',
      '409 : demande expirée, retirée ou déjà traitée ; annonce plus en ligne ; dates déjà prises (`BOOKING_DATES_UNAVAILABLE`).',
    ].join('\n\n'),
  })
  @ApiOkResponse({ description: 'Demande acceptée', standardSchema: receivedBookingSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.received.accept(user, id, contextOf(request));
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.OK)
  @BookingIdParam()
  @ApiOperation({
    summary: 'Refuser une demande',
    description: `${MANAGERS} 403 si l’agence est suspendue. Motif obligatoire, commentaire facultatif (jamais montré au locataire pour RENTER_PROFILE). 409 : demande expirée, retirée ou déjà traitée.`,
  })
  @ApiOkResponse({ description: 'Demande refusée', standardSchema: receivedBookingSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: declineBookingSchema }) body: DeclineBooking,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.received.decline(user, id, body, contextOf(request));
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @BookingIdParam()
  @ApiOperation({
    summary: 'Annuler une réservation acceptée ou payée',
    description: `${MANAGERS} 403 si l’agence est suspendue. Motif obligatoire, commentaire interne facultatif. Le locataire est remboursé en totalité et prévenu, les dates sont libérées ; aucune pénalité, mais l’annulation est tracée. 409 : demande encore en attente (à refuser), réservation plus active ou départ passé.`,
  })
  @ApiOkResponse({ description: 'Réservation annulée', standardSchema: receivedBookingSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: ownerCancelSchema }) body: OwnerCancel,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.received.cancel(user, id, body, contextOf(request));
  }
}
