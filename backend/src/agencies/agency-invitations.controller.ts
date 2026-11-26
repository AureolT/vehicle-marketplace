import { Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import {
  ApiCookieAuth,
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
import { agencySchema, invitationListSchema, uuidParamSchema } from './agencies.schemas.js';
import { AgencyInvitationsService } from './agency-invitations.service.js';

const InvitationIdParam = () =>
  ApiParam({ name: 'id', description: 'Identifiant de l’invitation', format: 'uuid' });

@ApiTags('Agences')
@ApiCookieAuth()
@Controller('agency-invitations')
export class AgencyInvitationsController {
  constructor(private readonly invitations: AgencyInvitationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister mes invitations',
    description:
      'Invitations en attente adressées au numéro de mon compte. 403 si ce numéro n’est pas encore vérifié.',
  })
  @ApiOkResponse({ description: 'Mes invitations', standardSchema: invitationListSchema })
  @ApiErrorResponses(401, 403)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.invitations.listMine(user);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @InvitationIdParam()
  @ApiOperation({
    summary: 'Accepter une invitation',
    description: 'Je deviens membre de l’agence. Numéro vérifié exigé.',
  })
  @ApiOkResponse({ description: 'Agence rejointe', standardSchema: agencySchema })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitations.accept(user, id, contextOf(request));
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @InvitationIdParam()
  @ApiOperation({ summary: 'Refuser une invitation', description: 'Numéro vérifié exigé.' })
  @ApiNoContentResponse({ description: 'Invitation refusée' })
  @ApiErrorResponses(400, 401, 403, 404)
  async decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.invitations.decline(user, id, contextOf(request));
  }
}
