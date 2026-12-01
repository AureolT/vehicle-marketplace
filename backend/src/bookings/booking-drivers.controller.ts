import { Body, Controller, Delete, Get, Param, Put, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import {
  type AssignDriver,
  assignDriverSchema,
  driverCandidateListSchema,
  missionPageSchema,
  type MissionQuery,
  missionQuerySchema,
  missionSchema,
} from './booking-drivers.schemas.js';
import { BookingDriversService } from './booking-drivers.service.js';
import { receivedBookingSchema } from './received-bookings.schemas.js';

const MANAGERS =
  'Réservé au titulaire et aux gérants de l’agence (404 pour toute autre personne, y compris un chauffeur ; 403 si l’agence est suspendue).';

const BookingIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' });

@ApiTags('Réservations')
@ApiCookieAuth()
@Controller('bookings')
export class BookingDriversController {
  constructor(private readonly drivers: BookingDriversService) {}

  @Get('received/:id/drivers')
  @BookingIdParam()
  @ApiOperation({
    summary: 'Lister les chauffeurs proposés pour une réservation',
    description: `${MANAGERS} Chauffeurs de l’agence, avec leur permis (vérifié ou non) et leur disponibilité sur les dates. 409 si la réservation n’est pas une location avec chauffeur d’une agence.`,
  })
  @ApiOkResponse({ description: 'Chauffeurs', standardSchema: driverCandidateListSchema })
  @ApiErrorResponses(400, 401, 404, 409)
  candidates(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.drivers.candidates(user.id, id);
  }

  @Put('received/:id/driver')
  @BookingIdParam()
  @ApiOperation({
    summary: 'Affecter ou changer le chauffeur',
    description: [
      `${MANAGERS} Location avec chauffeur d’une agence, acceptée ou payée, avant le départ (409 sinon).`,
      '422 : la personne n’est pas chauffeur de l’agence, ou son permis n’est pas vérifié. 409 `DRIVER_UNAVAILABLE` : le chauffeur a déjà une mission sur ces dates.',
      'Le chauffeur est prévenu dans l’application et par e-mail, l’ancien aussi en cas de changement.',
    ].join('\n\n'),
  })
  @ApiOkResponse({
    description: 'Réservation avec son chauffeur',
    standardSchema: receivedBookingSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409, 422)
  assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: assignDriverSchema }) body: AssignDriver,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drivers.assign(user, id, body.driverId, contextOf(request));
  }

  @Delete('received/:id/driver')
  @BookingIdParam()
  @ApiOperation({
    summary: 'Retirer le chauffeur',
    description: `${MANAGERS} Avant le départ. Le chauffeur est prévenu. 409 si aucun chauffeur n’est affecté ou si la réservation n’est plus modifiable.`,
  })
  @ApiOkResponse({
    description: 'Réservation sans chauffeur',
    standardSchema: receivedBookingSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  unassign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drivers.unassign(user, id, contextOf(request));
  }

  @Get('missions')
  @ApiOperation({
    summary: 'Lister mes missions de chauffeur',
    description:
      'Locations auxquelles le compte connecté est affecté comme chauffeur. À venir : de la plus proche à la plus lointaine ; passées : de la plus récente à la plus ancienne. Jamais de prix. 20 par page.',
  })
  @ApiOkResponse({ description: 'Page de missions', standardSchema: missionPageSchema })
  @ApiErrorResponses(400, 401)
  missions(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: missionQuerySchema }) query: MissionQuery,
  ) {
    return this.drivers.missions(user.id, query);
  }

  @Get('missions/:id')
  @BookingIdParam()
  @ApiOperation({
    summary: 'Consulter une de mes missions',
    description:
      'Réservée au chauffeur affecté (404 sinon). Véhicule avec son immatriculation, dates, lieu de remise ; nom complet et téléphone du locataire seulement une fois la réservation payée.',
  })
  @ApiOkResponse({ description: 'Mission', standardSchema: missionSchema })
  @ApiErrorResponses(400, 401, 404)
  mission(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.drivers.mission(user.id, id);
  }
}
