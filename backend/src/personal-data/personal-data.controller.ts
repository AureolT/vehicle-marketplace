import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, Res } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import { codeRequestAcceptedSchema } from '../auth/auth.schemas.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { userIdParamSchema } from '../admin/admin.schemas.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import { AccountDeletionService } from './account-deletion.service.js';
import { DataExportService, toDataExportDto } from './data-export.service.js';
import {
  type AccountDeletionInput,
  accountDeletionResultSchema,
  accountDeletionSchema,
  dataExportLinkSchema,
  dataExportSchema,
  exportIdParamSchema,
  type OperatorDeletionInput,
  operatorDeletionSchema,
  personalDataStatusSchema,
} from './personal-data.schemas.js';

@ApiTags('Mes données')
@ApiCookieAuth()
@Controller('users/me/data')
export class PersonalDataController {
  constructor(
    private readonly exports: DataExportService,
    private readonly deletions: AccountDeletionService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'État de « Mes données »',
    description:
      'Dernière copie demandée, et si le compte peut être supprimé (avec ce qui bloque) et comment confirmer.',
  })
  @ApiOkResponse({ description: 'État', standardSchema: personalDataStatusSchema })
  @ApiErrorResponses(401)
  async status(@CurrentUser() user: AuthenticatedUser) {
    const [latest, deletion] = await Promise.all([
      this.exports.latest(user.id),
      this.deletions.status(user.id),
    ]);
    return { latestExport: latest ? toDataExportDto(latest) : null, deletion };
  }

  @Post('exports')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Demander une copie de ses données',
    description:
      'Archive ZIP préparée en arrière-plan (JSON lisible et fichiers) ; un e-mail et une notification préviennent quand elle est prête. Téléchargeable 7 jours. 409 si une copie est déjà en préparation, 429 si une copie a été demandée ces dernières 24 heures.',
  })
  @ApiAcceptedResponse({ description: 'Copie demandée', standardSchema: dataExportSchema })
  @ApiErrorResponses(401, 409, 429)
  async requestExport(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest,
  ) {
    return toDataExportDto(await this.exports.request(user.id, contextOf(request)));
  }

  @Get('exports/:id/link')
  @ApiOperation({
    summary: 'Lien de téléchargement d’une copie',
    description:
      'Lien signé valable 10 minutes. 404 si la copie a expiré ou appartient à un autre compte.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant de la copie', format: 'uuid' })
  @ApiOkResponse({ description: 'Lien', standardSchema: dataExportLinkSchema })
  @ApiErrorResponses(400, 401, 404)
  link(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: exportIdParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.exports.downloadUrl(user.id, id, contextOf(request));
  }

  @Post('deletion/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Recevoir un code pour supprimer son compte',
    description:
      'Pour un compte sans mot de passe (Google) : code envoyé à l’adresse du compte. 409 si quelque chose bloque la suppression.',
  })
  @ApiAcceptedResponse({ description: 'Code envoyé', standardSchema: codeRequestAcceptedSchema })
  @ApiErrorResponses(400, 401, 409, 429)
  requestDeletionCode(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deletions.requestCode(user.id, contextOf(request));
  }

  @Post('deletion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Supprimer son compte',
    description:
      'Confirmé par le mot de passe (ou le code e-mail d’un compte Google). Refusé (409, `ACCOUNT_DELETION_BLOCKED`) tant qu’une réservation acceptée ou en cours, une mission, un litige ouvert, un virement en attente ou une dette existe, ou pour le titulaire d’une agence qui a d’autres membres. Ferme les sessions, refuse ou retire les demandes en attente ; connexion impossible ensuite. Données personnelles effacées après 30 jours ; pièces comptables conservées 10 ans, anonymisées.',
  })
  @ApiOkResponse({ description: 'Compte supprimé', standardSchema: accountDeletionResultSchema })
  @ApiErrorResponses(400, 401, 409, 429)
  async deleteAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: accountDeletionSchema }) body: AccountDeletionInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.deletions.request(user.id, body, contextOf(request));
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    return result;
  }
}

// Demandes reçues hors de l'application (CU-DON-01, variantes A et B).
@ApiTags('Administration')
@Roles('ADMIN')
@Controller('admin/users/:id')
export class AdminPersonalDataController {
  constructor(
    private readonly exports: DataExportService,
    private readonly deletions: AccountDeletionService,
  ) {}

  @Post('data-export')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Préparer la copie des données d’un compte',
    description:
      'Rôle requis : ADMIN, après vérification de l’identité du demandeur. Le compte est prévenu par e-mail quand l’archive est prête. 409 si une copie est déjà en préparation.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant du compte', format: 'uuid' })
  @ApiAcceptedResponse({ description: 'Copie demandée', standardSchema: dataExportSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async requestExport(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.deletions.assertExists(id);
    return toDataExportDto(
      await this.exports.request(id, { ...contextOf(request), operatorId: admin.id }),
    );
  }

  @Post('deletion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Supprimer un compte à sa demande',
    description:
      'Rôle requis : ADMIN, après vérification de l’identité du demandeur ; motif conservé dans le journal d’audit. Mêmes conditions et mêmes effets que la suppression par le compte.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant du compte', format: 'uuid' })
  @ApiOkResponse({ description: 'Compte supprimé', standardSchema: accountDeletionResultSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  deleteAccount(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Body({ schema: operatorDeletionSchema }) body: OperatorDeletionInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.deletions.requestByOperator(admin.id, id, body.reason, contextOf(request));
  }

  @Post('deletion/cancel')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Annuler la suppression d’un compte',
    description:
      'Rôle requis : ADMIN. Possible tant que l’effacement n’a pas eu lieu : le compte redevient actif. 409 si le compte n’est pas supprimé ou déjà effacé.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant du compte', format: 'uuid' })
  @ApiNoContentResponse({ description: 'Suppression annulée' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async cancelDeletion(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.deletions.cancel(admin.id, id, contextOf(request));
  }
}
