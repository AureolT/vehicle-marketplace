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
import {
  type AuthenticatedRequest,
  CurrentUser,
  PublicWithViewer,
  Viewer,
} from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { REVIEW_POLICY } from './review-rules.js';
import { ReviewQueriesService } from './review-queries.service.js';
import { ReviewReportsService } from './review-reports.service.js';
import {
  myReviewPageSchema,
  type MyReviewsQuery,
  myReviewsQuerySchema,
  type NewReviewReport,
  newReviewReportSchema,
  reviewPageSchema,
  type ReviewPageQuery,
  reviewPageQuerySchema,
  reviewReportSchema,
} from './reviews.schemas.js';

const PAGE = `${REVIEW_POLICY.pageSize} avis par page, du plus récent au plus ancien ; seuls les avis publiés et non masqués, qui seuls comptent dans les moyennes (montrées à partir de 3 avis). \`reportedByMe\` si le compte connecté les a signalés.`;

@ApiTags('Avis')
@Controller()
export class ReviewPagesController {
  constructor(
    private readonly queries: ReviewQueriesService,
    private readonly reports: ReviewReportsService,
  ) {}

  @PublicWithViewer()
  @Get('listings/:id/reviews')
  @ApiParam({ name: 'id', description: 'Identifiant de l’annonce', format: 'uuid' })
  @ApiOperation({
    summary: 'Avis d’une annonce',
    description: `Public, sans session. Avis des locataires sur ce véhicule et moyennes par critère. ${PAGE} 404 si l’annonce n’est pas publique.`,
  })
  @ApiOkResponse({ description: 'Avis du véhicule', standardSchema: reviewPageSchema })
  @ApiErrorResponses(400, 404)
  listing(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: reviewPageQuerySchema }) query: ReviewPageQuery,
    @Viewer() viewer: AuthenticatedUser | null,
  ) {
    return this.queries.ofListing(id, query.page, viewer);
  }

  @Get('bookings/:id/renter-reviews')
  @ApiCookieAuth()
  @ApiParam({ name: 'id', description: 'Identifiant de la demande reçue', format: 'uuid' })
  @ApiOperation({
    summary: 'Avis sur le locataire d’une demande',
    description: `Réservé au loueur de la demande (propriétaire, titulaire ou gérant ; 404 pour les autres comptes, le locataire et le chauffeur). Avis des loueurs précédents sur ce locataire. ${PAGE}`,
  })
  @ApiOkResponse({ description: 'Avis sur le locataire', standardSchema: reviewPageSchema })
  @ApiErrorResponses(400, 401, 404)
  renter(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: reviewPageQuerySchema }) query: ReviewPageQuery,
  ) {
    return this.queries.ofRenter(user, id, query.page);
  }

  @Get('reviews/mine')
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'Mes avis',
    description: `\`received\` : avis publiés sur le compte, comme locataire et comme loueur (propriétaire, ou titulaire et gérant pour l’agence). \`written\` : avis écrits par le compte, publiés ou non. ${REVIEW_POLICY.pageSize} par page, les plus récents d’abord.`,
  })
  @ApiOkResponse({ description: 'Avis du compte', standardSchema: myReviewPageSchema })
  @ApiErrorResponses(400, 401)
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: myReviewsQuerySchema }) query: MyReviewsQuery,
  ) {
    return this.queries.mine(user, query);
  }

  @Post('reviews/:id/reports')
  @ApiCookieAuth()
  @ApiParam({ name: 'id', description: 'Identifiant de l’avis', format: 'uuid' })
  @ApiOperation({
    summary: 'Signaler un avis',
    description: [
      'Avis publié et visible du compte : tout avis sur un loueur ; un avis sur un locataire pour ce locataire et les loueurs qui ont reçu une demande de sa part (404 sinon).',
      'L’avis reste visible : l’opératrice décide (phase 9).',
      '409 : son propre avis (`REVIEW_OWN`), ou déjà signalé par ce compte (`REVIEW_ALREADY_REPORTED`).',
      `429 : plus de ${REVIEW_POLICY.reportsPerHour} signalements en une heure.`,
    ].join('\n\n'),
  })
  @ApiCreatedResponse({ description: 'Signalement enregistré', standardSchema: reviewReportSchema })
  @ApiErrorResponses(400, 401, 404, 409, 429)
  report(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: newReviewReportSchema }) body: NewReviewReport,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reports.report(user, id, body, contextOf(request));
  }
}
