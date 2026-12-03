import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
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
import { bookingReviewsSchema, type NewReview, newReviewSchema } from './reviews.schemas.js';
import { ReviewsService } from './reviews.service.js';

const PARTIES =
  'Le locataire, ou le propriétaire, le titulaire ou un gérant de l’agence (404 pour les autres comptes et pour le chauffeur).';

@ApiTags('Avis')
@ApiCookieAuth()
@Controller('bookings/:id/reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Avis d’une réservation',
    description: `${PARTIES} Avis de ce côté (publié ou non), avis de l’autre partie une fois publié seulement, et si le compte peut encore écrire (location terminée, moins de 14 jours, pas encore d’avis de ce côté).`,
  })
  @ApiOkResponse({ description: 'Avis de la réservation', standardSchema: bookingReviewsSchema })
  @ApiErrorResponses(400, 401, 404)
  state(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
  ) {
    return this.reviews.state(user, id);
  }

  @Post()
  @ApiParam({ name: 'id', description: 'Identifiant de la réservation', format: 'uuid' })
  @ApiOperation({
    summary: 'Laisser un avis',
    description: `${PARTIES} Location terminée après un départ signé (409 \`REVIEW_NOT_OPEN\`), dans les 14 jours (409 \`REVIEW_CLOSED\`), un avis par côté (409 \`REVIEW_ALREADY_SENT\`). Notes de 1 à 5 ; commentaire facultatif sans numéro, adresse e-mail ni lien (400). L’avis reste invisible de l’autre partie : les deux sont publiés ensemble à l’envoi du second, ou seul à la fin des 14 jours. Non modifiable ensuite.`,
  })
  @ApiCreatedResponse({
    description: 'Avis de la réservation',
    standardSchema: bookingReviewsSchema,
  })
  @ApiErrorResponses(400, 401, 404, 409)
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: idParamSchema }) id: string,
    @Body({ schema: newReviewSchema }) body: NewReview,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reviews.submit(user, id, body, contextOf(request));
  }
}
