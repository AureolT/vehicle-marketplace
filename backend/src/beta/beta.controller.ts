import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Public, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  type CreateInvitationInput,
  betaStatusSchema,
  createdInvitationSchema,
  createInvitationSchema,
  invitationDetailSchema,
  invitationIdParamSchema,
  invitationListSchema,
  invitationSchema,
} from './beta.schemas.js';
import { BetaService } from './beta.service.js';

@Public()
@ApiTags('Bêta')
@Controller('beta')
export class BetaController {
  constructor(private readonly beta: BetaService) {}

  @Get()
  @ApiOperation({
    summary: 'État de la bêta',
    description:
      'Public, sans session. Indique si un code d’invitation est demandé pour créer un compte, et l’adresse pour en demander un.',
  })
  @ApiOkResponse({ description: 'État de la bêta', standardSchema: betaStatusSchema })
  status() {
    return this.beta.status();
  }
}

@ApiTags('Administration')
@Roles('ADMIN')
@Controller('admin/invitations')
export class AdminInvitationsController {
  constructor(private readonly beta: BetaService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les codes d’invitation',
    description: 'Rôle requis : ADMIN. Du plus récent au plus ancien (500 au plus).',
  })
  @ApiOkResponse({ description: 'Codes d’invitation', standardSchema: invitationListSchema })
  @ApiErrorResponses(401, 403)
  list() {
    return this.beta.list();
  }

  @Post()
  @ApiOperation({
    summary: 'Créer un code d’invitation',
    description:
      'Rôle requis : ADMIN. Le code (`DHN-XXXX-XXXX`) est renvoyé **une seule fois** : seule son empreinte est gardée.',
  })
  @ApiCreatedResponse({ description: 'Code créé', standardSchema: createdInvitationSchema })
  @ApiErrorResponses(400, 401, 403)
  create(
    @CurrentUser() admin: AuthenticatedUser,
    @Body({ schema: createInvitationSchema }) body: CreateInvitationInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.beta.create(admin.id, body, contextOf(request));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’un code d’invitation',
    description: 'Rôle requis : ADMIN. Avec les comptes créés grâce à lui.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant du code', format: 'uuid' })
  @ApiOkResponse({ description: 'Code d’invitation', standardSchema: invitationDetailSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  detail(@Param('id', { schema: invitationIdParamSchema }) id: string) {
    return this.beta.detail(id);
  }

  @Post(':id/disable')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Désactiver un code d’invitation',
    description:
      'Rôle requis : ADMIN. Le code ne crée plus de compte ; ceux déjà créés ne changent pas.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant du code', format: 'uuid' })
  @ApiOkResponse({ description: 'Code désactivé', standardSchema: invitationSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  disable(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: invitationIdParamSchema }) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.beta.disable(admin.id, id, contextOf(request));
  }
}
