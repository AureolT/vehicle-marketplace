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
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  agencyListSchema,
  agencyMemberListSchema,
  agencyMemberSchema,
  agencySchema,
  type CreateAgencyInput,
  createAgencySchema,
  type CreateInvitationInput,
  createInvitationSchema,
  invitationListSchema,
  invitationSchema,
  type UpdateAgencyInput,
  updateAgencySchema,
  type UpdateMemberInput,
  updateMemberSchema,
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
      'Le créateur devient gérant (MANAGER). Statut initial : en attente de vérification (documents en phase 2). 5 agences créées maximum par utilisateur.',
  })
  @ApiCreatedResponse({ description: 'Agence créée', standardSchema: agencySchema })
  @ApiErrorResponses(400, 401, 422)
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
    description: 'Agences dont je suis membre, avec mon rôle.',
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
    description: 'Rôle d’agence requis : gérant (MANAGER).',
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
  @ApiOperation({ summary: 'Lister les membres d’une agence', description: 'Réservé aux membres.' })
  @ApiOkResponse({ description: 'Membres', standardSchema: agencyMemberListSchema })
  @ApiErrorResponses(400, 401, 404)
  listMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ) {
    return this.agencies.listMembers(user, id);
  }

  @Patch(':id/members/:userId')
  @AgencyIdParam()
  @ApiParam({ name: 'userId', description: 'Identifiant du membre', format: 'uuid' })
  @ApiOperation({
    summary: 'Changer le rôle d’un membre',
    description: 'Rôle d’agence requis : gérant. L’agence doit garder au moins un gérant (422).',
  })
  @ApiOkResponse({ description: 'Membre mis à jour', standardSchema: agencyMemberSchema })
  @ApiErrorResponses(400, 401, 403, 404, 422)
  updateMember(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Param('userId', { schema: uuidParamSchema }) userId: string,
    @Body({ schema: updateMemberSchema }) body: UpdateMemberInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.agencies.updateMemberRole(user, id, userId, body.role, contextOf(request));
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AgencyIdParam()
  @ApiParam({ name: 'userId', description: 'Identifiant du membre', format: 'uuid' })
  @ApiOperation({
    summary: 'Retirer un membre ou quitter l’agence',
    description:
      'Retirer un autre membre : rôle gérant requis. Quitter (son propre identifiant) : tout membre. L’agence doit garder au moins un gérant (422).',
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
      'Rôle d’agence requis : gérant. La personne est prévenue par SMS et répond une fois connectée avec ce numéro. Invitation valable 7 jours ; 20 invitations par jour et par agence.',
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
    description: 'Rôle d’agence requis : gérant.',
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
    description: 'Rôle d’agence requis : gérant.',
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
}
