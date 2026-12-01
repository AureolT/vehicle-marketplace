import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import { codeRequestAcceptedSchema } from '../auth/auth.schemas.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  agencyListSchema,
  agencyMemberListSchema,
  agencySchema,
  type CreateAgencyInput,
  createAgencySchema,
  type CreateInvitationInput,
  createInvitationSchema,
  invitationListSchema,
  invitationSchema,
  type OwnershipTransferInput,
  ownershipTransferSchema,
  type UpdateAgencyInput,
  updateAgencySchema,
  uuidParamSchema,
} from './agencies.schemas.js';
import { AgenciesService } from './agencies.service.js';
import { AgencyInvitationsService } from './agency-invitations.service.js';

const AgencyIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant de l’agence', format: 'uuid' });

@ApiTags('Agences')
@ApiCookieAuth()
@Controller('agencies')
export class AgenciesController {
  constructor(
    private readonly agencies: AgenciesService,
    private readonly invitations: AgencyInvitationsService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Créer une agence',
    description:
      'Numéro vérifié exigé (403). Le créateur devient titulaire (OWNER), et aussi gérant (MANAGER) s’il gère lui-même l’agence ; sinon, une invitation est envoyée par SMS au gérant indiqué. Statut initial : en attente de vérification. 5 agences créées maximum par utilisateur.',
  })
  @ApiCreatedResponse({ description: 'Agence créée', standardSchema: agencySchema })
  @ApiErrorResponses(400, 401, 403, 409, 422, 429)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createAgencySchema }) body: CreateAgencyInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.create(user, body, contextOf(request));
  }

  @Get('mine')
  @ApiOperation({
    summary: 'Lister mes agences',
    description: 'Agences dont je suis membre, avec mes rôles.',
  })
  @ApiOkResponse({ description: 'Mes agences', standardSchema: agencyListSchema })
  @ApiErrorResponses(401)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.agencies.listMine(user);
  }

  @Get(':id')
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Consulter une agence',
    description: 'Réservé aux membres de l’agence.',
  })
  @ApiOkResponse({ description: 'Agence', standardSchema: agencySchema })
  @ApiErrorResponses(400, 401, 404)
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.agencies.get(user, id);
  }

  @Patch(':id')
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Modifier une agence',
    description: 'Rôle d’agence requis : titulaire ou gérant.',
  })
  @ApiOkResponse({ description: 'Agence mise à jour', standardSchema: agencySchema })
  @ApiErrorResponses(400, 401, 403, 404)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: updateAgencySchema }) body: UpdateAgencyInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.update(user, id, body, contextOf(request));
  }

  @Get(':id/members')
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Lister les membres d’une agence',
    description: 'Réservé au titulaire et aux gérants (un chauffeur reçoit 403).',
  })
  @ApiOkResponse({ description: 'Membres', standardSchema: agencyMemberListSchema })
  @ApiErrorResponses(400, 401, 404)
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.agencies.listMembers(user, id);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AgencyIdParam()
  @ApiParam({ name: 'userId', description: 'Identifiant du membre', format: 'uuid' })
  @ApiOperation({
    summary: 'Retirer un membre ou quitter l’agence',
    description:
      'Retirer un autre membre : titulaire (tout membre sauf lui-même), ou gérant pour un chauffeur (403 pour un gérant). Quitter (son propre identifiant) : tout membre, chauffeur compris, sauf le titulaire, qui doit d’abord transférer la titularité (422). Un chauffeur qui part perd ses missions à venir ; le titulaire et les gérants sont prévenus.',
  })
  @ApiNoContentResponse({ description: 'Membre retiré' })
  @ApiErrorResponses(400, 401, 403, 404, 422)
  async removeMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Param('userId', { schema: uuidParamSchema }) userId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.agencies.removeMember(user, id, userId, contextOf(request));
  }

  @Post(':id/invitations')
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Inviter une personne par son numéro',
    description:
      'Inviter un gérant (MANAGER) : titulaire uniquement. Inviter un chauffeur (DRIVER) : titulaire ou gérant. La personne est prévenue par SMS et répond une fois connectée avec ce numéro, vérifié. Invitation valable 7 jours ; 20 invitations par jour et par agence.',
  })
  @ApiCreatedResponse({ description: 'Invitation envoyée', standardSchema: invitationSchema })
  @ApiErrorResponses(400, 401, 403, 404, 409, 429)
  invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: createInvitationSchema }) body: CreateInvitationInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitations.invite(user, id, body, contextOf(request));
  }

  @Get(':id/invitations')
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Lister les invitations en attente',
    description: 'Rôle d’agence requis : titulaire ou gérant.',
  })
  @ApiOkResponse({ description: 'Invitations en attente', standardSchema: invitationListSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  listInvitations(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.invitations.listForAgency(user, id);
  }

  @Delete(':id/invitations/:invitationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AgencyIdParam()
  @ApiParam({ name: 'invitationId', description: 'Identifiant de l’invitation', format: 'uuid' })
  @ApiOperation({
    summary: 'Annuler une invitation',
    description:
      'Invitation d’un gérant : titulaire uniquement. Invitation d’un chauffeur : titulaire ou gérant.',
  })
  @ApiNoContentResponse({ description: 'Invitation annulée' })
  @ApiErrorResponses(400, 401, 403, 404)
  async revokeInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Param('invitationId', { schema: uuidParamSchema }) invitationId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.invitations.revoke(user, id, invitationId, contextOf(request));
  }

  @Post(':id/ownership/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Recevoir le code de transfert de titularité',
    description:
      'Rôle d’agence requis : titulaire, au numéro vérifié. Envoie un code par SMS au titulaire.',
  })
  @ApiAcceptedResponse({ description: 'Code envoyé', standardSchema: codeRequestAcceptedSchema })
  @ApiErrorResponses(400, 401, 403, 404, 429)
  requestOwnershipCode(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.requestOwnershipTransferCode(user, id, contextOf(request));
  }

  @Post(':id/ownership')
  @HttpCode(HttpStatus.OK)
  @AgencyIdParam()
  @ApiOperation({
    summary: 'Transférer la titularité de l’agence',
    description:
      'Rôle d’agence requis : titulaire. Le nouveau titulaire doit être gérant de l’agence avec un numéro vérifié (422 sinon). Code SMS du titulaire exigé (400 s’il est faux). L’ancien titulaire reste gérant.',
  })
  @ApiOkResponse({
    description: 'Titularité transférée ; agence vue par l’ancien titulaire',
    standardSchema: agencySchema,
  })
  @ApiErrorResponses(400, 401, 403, 404, 422)
  transferOwnership(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: ownershipTransferSchema }) body: OwnershipTransferInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.transferOwnership(user, id, body, contextOf(request));
  }
}
