import { Body, Controller, HttpCode, HttpStatus, Patch, Post, Req } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser } from '../auth/auth.decorators.js';
import { codeRequestAcceptedSchema, userProfileSchema } from '../auth/auth.schemas.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  type UpdateProfileInput,
  updateProfileSchema,
  type VerifyPhoneInput,
  verifyPhoneSchema,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

@ApiTags('Profil')
@ApiCookieAuth()
@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Patch()
  @ApiOperation({
    summary: 'Modifier son profil',
    description: 'Prénom, nom, e-mail. Une nouvelle adresse e-mail repasse en « non vérifiée ».',
  })
  @ApiOkResponse({ description: 'Profil mis à jour', standardSchema: userProfileSchema })
  @ApiErrorResponses(400, 401, 409)
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.users.updateProfile(user, body, contextOf(request));
  }

  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Changer ou définir son mot de passe',
    description:
      'Le mot de passe actuel est exigé si le compte en a un (compte Google : définition directe). Les autres sessions sont fermées ; la session courante est conservée. Bloqué après 5 erreurs en 15 minutes.',
  })
  @ApiNoContentResponse({ description: 'Mot de passe enregistré' })
  @ApiErrorResponses(400, 401, 429)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.users.changePassword(user, request.sessionToken as string, body, contextOf(request));
  }

  @Post('phone/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Recevoir un code pour vérifier son numéro',
    description:
      'Envoie un code par SMS au numéro du compte. Un numéro vérifié sera exigé pour réserver ou publier un véhicule, et pour accepter une invitation d’agence.',
  })
  @ApiAcceptedResponse({
    description: 'Code envoyé',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(401, 409, 429)
  requestPhoneVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.users.requestPhoneVerification(user, contextOf(request));
  }

  @Post('phone/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Vérifier son numéro avec le code reçu par SMS' })
  @ApiOkResponse({ description: 'Numéro vérifié', standardSchema: userProfileSchema })
  @ApiErrorResponses(400, 401, 409)
  verifyPhone(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: verifyPhoneSchema }) body: VerifyPhoneInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.users.verifyPhone(user, body, contextOf(request));
  }

  @Post('roles/owner')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Devenir propriétaire',
    description:
      'Ajoute le rôle propriétaire (OWNER) au compte, sans retirer le rôle locataire. Sans effet si déjà propriétaire. La publication de véhicules exigera en plus la vérification d’identité (phase 2).',
  })
  @ApiOkResponse({
    description: 'Profil avec le rôle propriétaire',
    standardSchema: userProfileSchema,
  })
  @ApiErrorResponses(401)
  becomeOwner(@CurrentUser() user: AuthenticatedUser, @Req() request: AuthenticatedRequest) {
    return this.users.becomeOwner(user, contextOf(request));
  }
}
