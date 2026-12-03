import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Public } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  emailFamilySchema,
  emailPreferencesSchema,
  type Unsubscribe,
  type UnsubscribeQuery,
  unsubscribeQuerySchema,
  unsubscribeSchema,
  unsubscribeStateSchema,
  type UpdateEmailPreference,
  updateEmailPreferenceSchema,
} from './email-preferences.schemas.js';
import { EmailPreferencesService } from './email-preferences.service.js';
import type { EmailFamilyKey } from './email-families.js';

@ApiTags('Notifications')
@Controller()
export class EmailPreferencesController {
  constructor(private readonly preferences: EmailPreferencesService) {}

  @Get('users/me/email-preferences')
  @ApiCookieAuth()
  @ApiOperation({
    summary: 'Mes choix d’e-mails',
    description:
      'Chaque famille d’e-mails, si elle se coupe (`optional`) et si elle est envoyée (`enabled`). La notification dans l’application est toujours enregistrée.',
  })
  @ApiOkResponse({ description: 'Choix des e-mails', standardSchema: emailPreferencesSchema })
  @ApiErrorResponses(401)
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.preferences.list(user.id);
  }

  @Put('users/me/email-preferences/:family')
  @ApiCookieAuth()
  @ApiParam({ name: 'family', enum: emailFamilySchema.options })
  @ApiOperation({
    summary: 'Couper ou rétablir une famille d’e-mails',
    description:
      'Seulement REMINDERS et REVIEWS ; 400 pour une famille toujours envoyée. Inscrit au journal d’audit.',
  })
  @ApiOkResponse({ description: 'Choix des e-mails', standardSchema: emailPreferencesSchema })
  @ApiErrorResponses(400, 401)
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('family', { schema: emailFamilySchema }) family: EmailFamilyKey,
    @Body({ schema: updateEmailPreferenceSchema }) body: UpdateEmailPreference,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.preferences.update(user.id, family, body.enabled, contextOf(request));
  }

  @Public()
  @Get('email-preferences/unsubscribe')
  @ApiOperation({
    summary: 'Lire un lien de désinscription',
    description:
      'Public, sans session. Famille du lien et si elle est envoyée ; ne change rien. 400 « Lien invalide. » pour un jeton modifié ou inconnu.',
  })
  @ApiOkResponse({ description: 'Famille du lien', standardSchema: unsubscribeStateSchema })
  @ApiErrorResponses(400)
  read(@Query({ schema: unsubscribeQuerySchema }) query: UnsubscribeQuery) {
    return this.preferences.fromLink(query.token);
  }

  @Public()
  @Post('email-preferences/unsubscribe')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Se désinscrire par le lien d’un e-mail',
    description:
      'Public, sans session : le jeton signé tient lieu de preuve, pour ce compte et cette famille seulement. Coupe la famille (ou la rétablit avec `enabled: true`). 400 « Lien invalide. » sinon.',
  })
  @ApiOkResponse({ description: 'Famille du lien', standardSchema: unsubscribeStateSchema })
  @ApiErrorResponses(400)
  unsubscribe(
    @Body({ schema: unsubscribeSchema }) body: Unsubscribe,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.preferences.updateFromLink(body.token, body.enabled, contextOf(request));
  }
}
