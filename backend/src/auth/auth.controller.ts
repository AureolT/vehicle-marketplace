import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiAcceptedResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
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
  type LoginInput,
  loginSchema,
  type PasswordResetInput,
  passwordResetSchema,
  phoneRequestSchema,
  type SignupInput,
  signupSchema,
  userProfileSchema,
} from './auth.schemas.js';
import { type AuthResult, AuthService } from './auth.service.js';
import type { AuthenticatedUser, RequestContext } from './session.service.js';

const contextOf = (request: AuthenticatedRequest): RequestContext => ({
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
  @Post('signup/request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: "Demander un code d'inscription par SMS",
    description:
      "Réponse identique que le numéro ait déjà un compte ou non. S'il en a un, le SMS invite à se connecter.",
  })
  @ApiAcceptedResponse({
    description: 'Demande prise en compte',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(400, 429)
  requestSignupCode(
    @Body({ schema: phoneRequestSchema }) body: { phone: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.auth.requestSignupCode(body.phone, contextOf(request));
  }

  @Public()
  @Post('signup')
  @ApiOperation({
    summary: 'Créer un compte avec le code reçu par SMS',
    description: 'Crée un compte locataire et ouvre une session (cookie httpOnly).',
  })
  @ApiCreatedResponse({
    description: 'Compte créé, session ouverte',
    standardSchema: userProfileSchema,
  })
  @ApiErrorResponses(400, 409)
  async signup(
    @Body({ schema: signupSchema }) body: SignupInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.openSession(response, await this.auth.signup(body, contextOf(request)));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Se connecter avec son numéro et son mot de passe',
    description:
      'Ouvre une session (cookie httpOnly). Bloqué temporairement après 5 échecs en 15 minutes.',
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
      "Réponse identique que le numéro ait un compte ou non (aucun SMS s'il n'en a pas).",
  })
  @ApiAcceptedResponse({
    description: 'Demande prise en compte',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(400, 429)
  requestPasswordReset(
    @Body({ schema: phoneRequestSchema }) body: { phone: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.auth.requestPasswordReset(body.phone, contextOf(request));
  }

  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Choisir un nouveau mot de passe avec le code reçu par SMS',
    description: 'Toutes les sessions ouvertes du compte sont révoquées.',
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
    response.cookie(SESSION_COOKIE, session.token, {
      httpOnly: true,
      secure: this.secureCookie,
      sameSite: 'lax',
      path: '/',
      expires: session.expiresAt,
    });
    return user;
  }
}
