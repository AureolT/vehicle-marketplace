import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Public, PublicWithViewer, Viewer } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  reviewPageSchema,
  type ReviewPageQuery,
  reviewPageQuerySchema,
} from '../reviews/reviews.schemas.js';
import { idParamSchema } from '../vehicles/vehicle-photos.schemas.js';
import { publicProfileSchema } from './profiles.schemas.js';
import { ProfilesService } from './profiles.service.js';

const PROFILE =
  'Public, sans session. Badges, ancienneté, locations terminées, note moyenne (à partir de 3 avis) et annonces publiées ; jamais de nom complet, téléphone, e-mail ni plaque.';
const REVIEWS =
  'Public, sans session. Avis des locataires sur tous ses véhicules, y compris les annonces retirées ; 10 par page, du plus récent au plus ancien. `reportedByMe` si le compte connecté les a signalés.';

@ApiTags('Profils publics')
@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Public()
  @Get('owners/:id')
  @ApiParam({ name: 'id', description: 'Identifiant du profil (`publisher.profileId`)' })
  @ApiOperation({
    summary: 'Profil public d’un propriétaire',
    description: `${PROFILE} 404 pour un compte suspendu ou qui n’est pas propriétaire.`,
  })
  @ApiOkResponse({ description: 'Profil public', standardSchema: publicProfileSchema })
  @ApiErrorResponses(400, 404)
  owner(@Param('id', { schema: idParamSchema }) id: string) {
    return this.profiles.owner(id);
  }

  @PublicWithViewer()
  @Get('owners/:id/reviews')
  @ApiParam({ name: 'id', description: 'Identifiant du profil' })
  @ApiOperation({ summary: 'Avis sur un propriétaire', description: REVIEWS })
  @ApiOkResponse({ description: 'Avis du propriétaire', standardSchema: reviewPageSchema })
  @ApiErrorResponses(400, 404)
  ownerReviews(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: reviewPageQuerySchema }) query: ReviewPageQuery,
    @Viewer() viewer: AuthenticatedUser | null,
  ) {
    return this.profiles.ownerReviews(id, query.page, viewer);
  }

  @Public()
  @Get('agencies/:id')
  @ApiParam({ name: 'id', description: 'Identifiant du profil (`publisher.profileId`)' })
  @ApiOperation({
    summary: 'Profil public d’une agence',
    description: `${PROFILE} 404 pour une agence non vérifiée ou suspendue.`,
  })
  @ApiOkResponse({ description: 'Profil public', standardSchema: publicProfileSchema })
  @ApiErrorResponses(400, 404)
  agency(@Param('id', { schema: idParamSchema }) id: string) {
    return this.profiles.agency(id);
  }

  @PublicWithViewer()
  @Get('agencies/:id/reviews')
  @ApiParam({ name: 'id', description: 'Identifiant du profil' })
  @ApiOperation({ summary: 'Avis sur une agence', description: REVIEWS })
  @ApiOkResponse({ description: 'Avis de l’agence', standardSchema: reviewPageSchema })
  @ApiErrorResponses(400, 404)
  agencyReviews(
    @Param('id', { schema: idParamSchema }) id: string,
    @Query({ schema: reviewPageQuerySchema }) query: ReviewPageQuery,
    @Viewer() viewer: AuthenticatedUser | null,
  ) {
    return this.profiles.agencyReviews(id, query.page, viewer);
  }
}
