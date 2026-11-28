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
import {
  myVerificationSchema,
  type SubmitDriverLicense,
  type SubmitIdentity,
  submitDriverLicenseSchema,
  submitIdentitySchema,
  verificationIdParamSchema,
  verificationRequestSchema,
} from './verification.schemas.js';
import { VerificationService } from './verification.service.js';

const SUBMIT_ERRORS =
  'Erreurs : 400 si une pièce manque, si un fichier n’appartient pas au compte ou n’a pas été envoyé pour cet usage, ou si la pièce est expirée ; 409 si un dossier est déjà en cours d’examen ou si la pièce est déjà vérifiée.';

@ApiTags('Vérification')
@ApiCookieAuth()
@Controller('verification')
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Get('me')
  @ApiOperation({
    summary: 'Consulter l’état de mes vérifications',
    description: 'Statut de la pièce d’identité et du permis de conduire du compte connecté.',
  })
  @ApiOkResponse({ description: 'Statuts de vérification', standardSchema: myVerificationSchema })
  @ApiErrorResponses(401)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.verification.myStatus(user.id);
  }

  @Post('identity')
  @ApiOperation({
    summary: 'Envoyer ma pièce d’identité',
    description: `Dépose un dossier d’identité (carte d’identité, CIP ou passeport, avec un selfie), examiné ensuite par un administrateur. Les fichiers sont envoyés au préalable par \`POST /files\`. ${SUBMIT_ERRORS}`,
  })
  @ApiCreatedResponse({
    description: 'Dossier en attente d’examen',
    standardSchema: verificationRequestSchema,
  })
  @ApiErrorResponses(400, 401, 409)
  submitIdentity(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: submitIdentitySchema }) body: SubmitIdentity,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.verification.submit(
      user.id,
      { kind: 'IDENTITY', ...body, documentExpiresOn: new Date(body.documentExpiresOn) },
      contextOf(request),
    );
  }

  @Post('driver-license')
  @ApiOperation({
    summary: 'Envoyer mon permis de conduire',
    description: `Dépose un dossier de permis (béninois ou international), examiné ensuite par un administrateur. Les fichiers sont envoyés au préalable par \`POST /files\`. ${SUBMIT_ERRORS}`,
  })
  @ApiCreatedResponse({
    description: 'Dossier en attente d’examen',
    standardSchema: verificationRequestSchema,
  })
  @ApiErrorResponses(400, 401, 409)
  submitDriverLicense(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: submitDriverLicenseSchema }) body: SubmitDriverLicense,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.verification.submit(
      user.id,
      { kind: 'DRIVER_LICENSE', ...body, documentExpiresOn: new Date(body.documentExpiresOn) },
      contextOf(request),
    );
  }

  @Get('requests/:id')
  @ApiParam({ name: 'id', description: 'Identifiant du dossier', format: 'uuid' })
  @ApiOperation({
    summary: 'Consulter un de mes dossiers',
    description:
      'Détail d’un dossier déposé par le compte connecté, avec la décision et son motif.',
  })
  @ApiOkResponse({ description: 'Dossier', standardSchema: verificationRequestSchema })
  @ApiErrorResponses(400, 401, 404)
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: verificationIdParamSchema }) id: string,
  ) {
    return this.verification.findForApplicant(user.id, id);
  }
}
