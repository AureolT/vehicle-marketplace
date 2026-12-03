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
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import {
  type AdminVehicleQuery,
  adminVehiclePageSchema,
  adminVehicleQuerySchema,
  adminVehicleSchema,
  type SuspensionInput,
  suspensionSchema,
} from './admin-vehicles.schemas.js';
import { AdminVehiclesService } from './admin-vehicles.service.js';

@ApiTags('Administration')
@ApiCookieAuth('session')
@Roles('ADMIN')
@Controller('admin/vehicles')
export class AdminVehiclesController {
  constructor(private readonly vehicles: AdminVehiclesService) {}

  @Get()
  @ApiOperation({
    summary: 'Rechercher les annonces',
    description: 'Rôle requis : ADMIN. Les plus récemment modifiées en tête, 20 par page.',
  })
  @ApiOkResponse({ description: 'Annonces', standardSchema: adminVehiclePageSchema })
  @ApiErrorResponses(400, 401, 403)
  list(@Query({ schema: adminVehicleQuerySchema }) query: AdminVehicleQuery) {
    return this.vehicles.list(query);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Suspendre une annonce',
    description:
      'Rôle requis : ADMIN. Annonce publiée seulement (409 sinon). Elle sort de la recherche ; le loueur voit le motif et ne peut pas la rétablir lui-même. Les réservations déjà acceptées ne changent pas.',
  })
  @ApiOkResponse({ description: 'Annonce suspendue', standardSchema: adminVehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  suspend(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: suspensionSchema }) body: SuspensionInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.suspend(admin, id, body, contextOf(request));
  }

  @Post(':id/reinstate')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Rétablir une annonce',
    description:
      'Rôle requis : ADMIN. Annonce suspendue par l’équipe seulement (409 sinon). Republiée, sauf si un document a expiré entre-temps : elle reste suspendue pour ce motif et le loueur envoie des documents à jour.',
  })
  @ApiOkResponse({ description: 'Annonce rétablie', standardSchema: adminVehicleSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  reinstate(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: suspensionSchema }) body: SuspensionInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.vehicles.reinstate(admin, id, body, contextOf(request));
  }
}
