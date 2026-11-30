import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser, Public } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  availabilitySchema,
  type CalendarWindowQuery,
  calendarWindowQuerySchema,
  type CreateUnavailability,
  createUnavailabilitySchema,
  unavailabilityListSchema,
  unavailabilitySchema,
} from './vehicle-calendar.schemas.js';
import { VehicleCalendarService } from './vehicle-calendar.service.js';
import { idParamSchema } from './vehicle-photos.schemas.js';

const VehicleIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant du véhicule', format: 'uuid' });

const MANAGERS =
  'Réservé au propriétaire du véhicule, ou au titulaire et au gérant de l’agence (404 pour toute autre personne, 403 si l’agence est suspendue).';

@ApiTags('Véhicules')
@Controller('vehicles/:id')
export class VehicleCalendarController {
  constructor(private readonly calendar: VehicleCalendarService) {}

  @Get('unavailabilities')
  @ApiCookieAuth()
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Lister les indisponibilités d’une annonce',
    description: `${MANAGERS} Périodes qui touchent la période consultée (par défaut : aujourd’hui et les 90 jours suivants, 6 mois au plus).`,
  })
  @ApiOkResponse({ description: 'Indisponibilités', standardSchema: unavailabilityListSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: calendarWindowQuerySchema }) query: CalendarWindowQuery,
  ) {
    return this.calendar.list(user, id, query);
  }

  @Post('unavailabilities')
  @ApiCookieAuth()
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Bloquer une période',
    description: `${MANAGERS} Jours entiers, bornes comprises, à partir d’aujourd’hui (heure du Bénin), 366 jours au plus. 409 si la période chevauche une indisponibilité déjà prévue ou si l’annonce est archivée.`,
  })
  @ApiCreatedResponse({ description: 'Période bloquée', standardSchema: unavailabilitySchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  add(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: createUnavailabilitySchema }) body: CreateUnavailability,
  ) {
    return this.calendar.add(user, id, body);
  }

  @Delete('unavailabilities/:periodId')
  @ApiCookieAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @VehicleIdParam()
  @ApiParam({ name: 'periodId', description: 'Identifiant de la période', format: 'uuid' })
  @ApiOperation({
    summary: 'Débloquer une période',
    description: `${MANAGERS} 409 si la période appartient à une réservation : il faut annuler la réservation.`,
  })
  @ApiNoContentResponse({ description: 'Période débloquée' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Param('periodId', { schema: idParamSchema }) periodId: string,
  ) {
    await this.calendar.remove(user, id, periodId);
  }

  @Get('availability')
  @Public()
  @VehicleIdParam()
  @ApiOperation({
    summary: 'Consulter les disponibilités d’une annonce publiée',
    description:
      'Public, sans session. Dates bloquées (sans leur motif), premier jour possible compte tenu du préavis, durées minimale et maximale. 404 si l’annonce n’est pas publiée.',
  })
  @ApiOkResponse({ description: 'Disponibilités', standardSchema: availabilitySchema })
  @ApiErrorResponses(400, 404)
  availability(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: calendarWindowQuerySchema }) query: CalendarWindowQuery,
  ) {
    return this.calendar.availability(id, query);
  }
}
