import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import type { Env } from '../config/env.schema.js';
import { SESSION_COOKIE } from './auth.constants.js';
import { type AuthenticatedRequest, CurrentUser, Public } from './auth.decorators.js';
import {
  codeRequestAcceptedSchema,
  type EmailVerificationInput,
  emailVerificationSchema,
  identifierRequestSchema,
  type LoginIdentifier,
  type LoginInput,
  loginSchema,
  type PasswordResetInput,
  passwordResetSchema,
  type SignupInput,
  signupSchema,
  userProfileSchema,
} from './auth.schemas.js';
import { type AuthResult, AuthService } from './auth.service.js';
import { setSessionCookie } from './session-cookie.js';
import type { AuthenticatedUser, RequestContext } from './session.service.js';

export const contextOf = (request: AuthenticatedRequest): RequestContext => ({
  ipAddress: request.ip ?? null,
  userAgent: request.get('user-agent') ?? null,
});

@ApiTags('Authentification')
@Controller('auth')
export class AuthController {
  private readonly secureCookie: boolean;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<Env, true>,
  ) {
    this.secureCookie = config.get('NODE_ENV', { infer: true }) === 'production';
  }

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Créer un compte',
    description:
      'Crée un compte locataire et envoie un code de confirmation par e-mail. Aucune session n’est ouverte avant la confirmation (POST /auth/email/verify). Le numéro de téléphone sera demandé plus tard, quand il sert. Une inscription jamais confirmée peut être reprise avec la même adresse. 409 si l’adresse appartient à un compte déjà confirmé. Limité à 10 inscriptions par heure et par adresse IP.',
  })
  @ApiAcceptedResponse({
    description: 'Compte créé, code envoyé par e-mail',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(400, 409, 429)
  signup(@Body({ schema: signupSchema }) body: SignupInput, @Req() request: AuthenticatedRequest) {
    return this.auth.signup(body, contextOf(request));
  }

  @Public()
  @Post('email/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Recevoir à nouveau le code de confirmation de l’e-mail',
    description:
      'Identifiant : e-mail ou numéro du compte. Réponse identique que le compte existe ou non ; aucun e-mail si l’adresse est déjà confirmée.',
  })
  @ApiAcceptedResponse({
    description: 'Demande prise en compte',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(400, 429)
  requestEmailCode(
    @Body({ schema: identifierRequestSchema }) body: { identifier: LoginIdentifier },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.auth.requestEmailCode(body.identifier, contextOf(request));
  }

  @Public()
  @Post('email/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirmer son adresse e-mail avec le code reçu',
    description: 'Confirme l’adresse et ouvre la session (cookie httpOnly).',
  })
  @ApiOkResponse({
    description: 'Adresse confirmée, session ouverte',
    standardSchema: userProfileSchema,
  })
  @ApiErrorResponses(400, 403)
  async verifyEmail(
    @Body({ schema: emailVerificationSchema }) body: EmailVerificationInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.openSession(response, await this.auth.verifyEmail(body, contextOf(request)));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Se connecter avec son e-mail ou son numéro et son mot de passe',
    description:
      'Ouvre une session (cookie httpOnly). Bloqué temporairement après 5 échecs en 15 minutes pour un même identifiant. Adresse e-mail pas encore confirmée : 403 avec `code: EMAIL_NOT_VERIFIED`, et un nouveau code est envoyé par e-mail.',
  })
  @ApiOkResponse({ description: 'Session ouverte', standardSchema: userProfileSchema })
  @ApiErrorResponses(400, 401, 403, 429)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.openSession(response, await this.auth.login(body, contextOf(request)));
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Se déconnecter', description: 'Révoque la session courante.' })
  @ApiNoContentResponse({ description: 'Session révoquée' })
  @ApiErrorResponses(401)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(user, request.sessionToken as string, contextOf(request));
    response.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  @Public()
  @Post('password/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Demander un code de réinitialisation du mot de passe',
    description:
      'Identifiant : e-mail (code envoyé par e-mail) ou numéro de mobile (code envoyé par SMS). Réponse identique que le compte existe ou non.',
  })
  @ApiAcceptedResponse({
    description: 'Demande prise en compte',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(400, 429)
  requestPasswordReset(
    @Body({ schema: identifierRequestSchema }) body: { identifier: LoginIdentifier },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.auth.requestPasswordReset(body.identifier, contextOf(request));
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Choisir un nouveau mot de passe avec le code reçu',
    description:
      'Toutes les sessions ouvertes du compte sont révoquées. Le code reçu confirme aussi l’adresse e-mail ou le numéro utilisé.',
  })
  @ApiNoContentResponse({ description: 'Mot de passe modifié' })
  @ApiErrorResponses(400)
  async resetPassword(
    @Body({ schema: passwordResetSchema }) body: PasswordResetInput,
    @Req() request: AuthenticatedRequest,
  ): Promise<void> {
    await this.auth.resetPassword(body, contextOf(request));
  }

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: "Consulter le profil de l'utilisateur connecté" })
  @ApiOkResponse({ description: 'Profil', standardSchema: userProfileSchema })
  @ApiErrorResponses(401)
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  private openSession(response: Response, { user, session }: AuthResult): AuthenticatedUser {
    setSessionCookie(response, session, this.secureCookie);
    return user;
  }
}
