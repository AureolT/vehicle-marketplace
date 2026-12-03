import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import {
  type AdminCityQuery,
  adminCityListSchema,
  adminCityQuerySchema,
  adminCitySchema,
  adminDashboardSchema,
  adminSettingListSchema,
  auditPageSchema,
  type AuditQuery,
  auditQuerySchema,
  type CityOrderInput,
  cityOrderSchema,
  type NewCityInput,
  newCitySchema,
  type UpdateCityInput,
  updateCitySchema,
} from './admin-catalog.schemas.js';
import { AdminCatalogService } from './admin-catalog.service.js';
import { AdminDashboardService } from './admin-dashboard.service.js';

@ApiTags('Administration')
@ApiCookieAuth('session')
@Roles('ADMIN')
@Controller('admin')
export class AdminCatalogController {
  constructor(
    private readonly catalog: AdminCatalogService,
    private readonly dashboards: AdminDashboardService,
  ) {}

  @Get('dashboard')
  @ApiOperation({
    summary: 'Tableau de bord',
    description:
      'Rôle requis : ADMIN. Files de travail avec leur nombre et l’ancienneté du plus ancien élément, prochaine décision de litige due, chiffres du mois (heure du Bénin). Aucune donnée personnelle.',
  })
  @ApiOkResponse({ description: 'Tableau de bord', standardSchema: adminDashboardSchema })
  @ApiErrorResponses(401, 403)
  dashboard() {
    return this.dashboards.dashboard();
  }

  @Get('cities')
  @ApiOperation({
    summary: 'Villes du pays',
    description:
      'Rôle requis : ADMIN. Toutes les villes, actives ou non, dans l’ordre de la liste.',
  })
  @ApiOkResponse({ description: 'Villes', standardSchema: adminCityListSchema })
  @ApiErrorResponses(400, 401, 403)
  cities(@Query({ schema: adminCityQuerySchema }) query: AdminCityQuery) {
    return this.catalog.cities(query.country);
  }

  @Post('cities')
  @ApiOperation({
    summary: 'Ajouter une ville',
    description:
      'Rôle requis : ADMIN. Placée en fin de liste. 409 si elle existe déjà dans le pays.',
  })
  @ApiOkResponse({ description: 'Ville ajoutée', standardSchema: adminCitySchema })
  @ApiErrorResponses(400, 401, 403, 409)
  addCity(
    @CurrentUser() admin: AuthenticatedUser,
    @Body({ schema: newCitySchema }) body: NewCityInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.addCity(admin, body, contextOf(request));
  }

  @Patch('cities/:id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Renommer, activer ou désactiver une ville',
    description:
      'Rôle requis : ADMIN. Une ville désactivée disparaît des choix ; les annonces qui l’utilisent restent publiées. Une ville n’est jamais supprimée. 409 pour un nom déjà pris.',
  })
  @ApiOkResponse({ description: 'Ville', standardSchema: adminCitySchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  updateCity(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: updateCitySchema }) body: UpdateCityInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.updateCity(admin, id, body, contextOf(request));
  }

  @Put('cities/order')
  @ApiOperation({
    summary: 'Ordonner les villes',
    description:
      'Rôle requis : ADMIN. Toutes les villes du pays dans l’ordre voulu (409 si la liste ne correspond pas).',
  })
  @ApiOkResponse({ description: 'Villes', standardSchema: adminCityListSchema })
  @ApiErrorResponses(400, 401, 403, 409)
  orderCities(
    @CurrentUser() admin: AuthenticatedUser,
    @Body({ schema: cityOrderSchema }) body: CityOrderInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.catalog.orderCities(admin, body, contextOf(request));
  }

  @Get('settings')
  @ApiOperation({
    summary: 'Réglages',
    description:
      'Rôle requis : ADMIN. Commission, délais et plafonds tels que configurés, en lecture seule : les changer reste un déploiement. Aucun secret.',
  })
  @ApiOkResponse({ description: 'Réglages', standardSchema: adminSettingListSchema })
  @ApiErrorResponses(401, 403)
  settings() {
    return this.catalog.settings();
  }

  @Get('audit')
  @ApiOperation({
    summary: 'Journal d’audit',
    description:
      'Rôle requis : ADMIN. Lecture seule, du plus récent au plus ancien, 50 par page. Filtres par type d’action, compte, cible, référence et période.',
  })
  @ApiOkResponse({ description: 'Événements', standardSchema: auditPageSchema })
  @ApiErrorResponses(400, 401, 403)
  audit(@Query({ schema: auditQuerySchema }) query: AuditQuery) {
    return this.catalog.auditLog(query);
  }
}
