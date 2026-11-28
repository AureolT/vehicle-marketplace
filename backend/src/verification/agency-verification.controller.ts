import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { AgencyAccess, OWNER_ONLY } from '../agencies/agency-access.service.js';
import { uuidParamSchema } from '../agencies/agencies.schemas.js';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  agencyVerificationSchema,
  type SubmitAgencyVerification,
  submitAgencyVerificationSchema,
  verificationRequestSchema,
} from './verification.schemas.js';
import { VerificationService } from './verification.service.js';

@ApiTags('Vérification')
@ApiCookieAuth()
@ApiParam({ name: 'id', description: 'Identifiant de l’agence', format: 'uuid' })
@Controller('agencies/:id/verification')
export class AgencyVerificationController {
  constructor(
    private readonly verification: VerificationService,
    private readonly access: AgencyAccess,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Consulter la vérification de l’agence',
    description:
      'Rôle d’agence requis : titulaire ou gérant. Statut de l’agence, de la pièce d’identité du titulaire et du dernier dossier déposé.',
  })
  @ApiOkResponse({
    description: 'État de la vérification',
    standardSchema: agencyVerificationSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404)
  async get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    await this.access.require(id, user.id);
    return this.verification.agencyStatus(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Déposer le dossier de l’agence',
    description:
      'Rôle d’agence requis : titulaire. RCCM et IFU, envoyés au préalable par `POST /files` (usage AGENCY_DOCUMENT). La pièce d’identité du titulaire doit être déposée avant (403 avec `code: IDENTITY_NOT_VERIFIED` sinon) ; elle doit être validée pour que l’agence le soit. 400 si une pièce manque ; 409 si un dossier est en cours d’examen ou si l’agence est déjà vérifiée.',
  })
  @ApiCreatedResponse({
    description: 'Dossier en attente d’examen',
    standardSchema: verificationRequestSchema,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: submitAgencyVerificationSchema }) body: SubmitAgencyVerification,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.access.require(id, user.id, { roles: OWNER_ONLY, mutation: true });
    return this.verification.submitAgency(user.id, id, body.documents, contextOf(request));
  }
}
