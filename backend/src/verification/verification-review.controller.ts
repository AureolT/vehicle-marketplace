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
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  type RejectVerification,
  rejectVerificationSchema,
  reviewDetailSchema,
  type ReviewListQuery,
  reviewListQuerySchema,
  reviewPageSchema,
  verificationIdParamSchema,
  verificationRequestSchema,
} from './verification.schemas.js';
import { VerificationService } from './verification.service.js';
import { VerificationReviewService } from './verification-review.service.js';

const RequestIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant du dossier', format: 'uuid' });

@ApiTags('Administration')
@Roles('ADMIN')
@Controller('admin/verifications')
export class VerificationReviewController {
  constructor(
    private readonly review: VerificationReviewService,
    private readonly verification: VerificationService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les dossiers de vérification',
    description:
      'Rôle requis : ADMIN. Par défaut, la file des dossiers en attente, du plus ancien au plus récent. Pagination par curseur.',
  })
  @ApiOkResponse({ description: 'Page de dossiers', standardSchema: reviewPageSchema })
  @ApiErrorResponses(400, 401, 403)
  list(@Query({ schema: reviewListQuerySchema }) query: ReviewListQuery) {
    return this.review.list(query);
  }

  @Get(':id')
  @RequestIdParam()
  @ApiOperation({
    summary: 'Examiner un dossier',
    description:
      'Rôle requis : ADMIN. Pièces avec un lien de lecture signé valable 5 minutes ; pour une agence, statut de l’identité du titulaire. Chaque consultation est inscrite au journal d’audit.',
  })
  @ApiOkResponse({ description: 'Dossier et pièces', standardSchema: reviewDetailSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  get(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: verificationIdParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.review.get(admin.id, id, contextOf(request));
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequestIdParam()
  @ApiOperation({
    summary: 'Valider un dossier',
    description:
      'Rôle requis : ADMIN. Impossible sur son propre dossier (403). 409 si le dossier a déjà été traité, ou pour une agence dont le titulaire n’a pas encore d’identité vérifiée. Une agence validée passe à « vérifiée ».',
  })
  @ApiOkResponse({ description: 'Dossier validé', standardSchema: verificationRequestSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  approve(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: verificationIdParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.verification.approve(admin.id, id, contextOf(request));
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequestIdParam()
  @ApiOperation({
    summary: 'Refuser un dossier',
    description:
      'Rôle requis : ADMIN. Motif obligatoire, précision obligatoire avec OTHER ; le message est montré à la personne, qui peut déposer un nouveau dossier. Impossible sur son propre dossier (403). 409 si le dossier a déjà été traité.',
  })
  @ApiOkResponse({ description: 'Dossier refusé', standardSchema: verificationRequestSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  reject(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: verificationIdParamSchema }) id: string,
    @Body({ schema: rejectVerificationSchema }) body: RejectVerification,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.verification.reject(admin.id, id, body, contextOf(request));
  }
}
