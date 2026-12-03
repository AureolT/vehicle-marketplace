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
  type AdminReviewQuery,
  adminReviewPageSchema,
  adminReviewQuerySchema,
  adminReviewSchema,
  type ModerateReviewInput,
  moderateReviewSchema,
  type RestoreReviewInput,
  restoreReviewSchema,
} from './admin-reviews.schemas.js';
import { AdminReviewsService } from './admin-reviews.service.js';

@ApiTags('Administration')
@ApiCookieAuth('session')
@Roles('ADMIN')
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: AdminReviewsService) {}

  @Get()
  @ApiOperation({
    summary: 'Avis signalés ou masqués',
    description:
      'Rôle requis : ADMIN. Chaque avis apparaît une fois, avec ses signalements (motifs, précisions), l’avis entier et la réservation. 20 par page.',
  })
  @ApiOkResponse({ description: 'Avis', standardSchema: adminReviewPageSchema })
  @ApiErrorResponses(400, 401, 403)
  list(@Query({ schema: adminReviewQuerySchema }) query: AdminReviewQuery) {
    return this.reviews.list(query);
  }

  @Post(':id/moderation')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Décider sur un avis signalé',
    description:
      'Rôle requis : ADMIN. Conserver, masquer un passage (400 s’il n’est pas dans le commentaire) ou masquer l’avis. Tous ses signalements ouverts sont clos ; l’auteur, la personne notée et ceux qui ont signalé sont prévenus. 409 s’il n’y a plus de signalement ouvert.',
  })
  @ApiOkResponse({ description: 'Avis après la décision', standardSchema: adminReviewSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  moderate(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: moderateReviewSchema }) body: ModerateReviewInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reviews.moderate(admin, id, body, contextOf(request));
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Rétablir un avis masqué',
    description:
      'Rôle requis : ADMIN. L’avis revient et compte de nouveau dans les moyennes ; l’auteur et la personne notée sont prévenus. 409 s’il n’est pas masqué.',
  })
  @ApiOkResponse({ description: 'Avis rétabli', standardSchema: adminReviewSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  restore(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: restoreReviewSchema }) body: RestoreReviewInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reviews.restore(admin, id, body, contextOf(request));
  }
}
