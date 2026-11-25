import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrorResponses } from '../../common/http/api-error-responses.decorator.js';
import type { Env } from '../../config/env.schema.js';
import { contextOf } from '../auth.controller.js';
import { type AuthenticatedRequest, Public } from '../auth.decorators.js';
import {
  codeRequestAcceptedSchema,
  type GoogleCompleteInput,
  googleCompleteSchema,
  googlePendingSchema,
  phoneRequestSchema,
  userProfileSchema,
} from '../auth.schemas.js';
import { cookieOptions, setSessionCookie } from '../session-cookie.js';
import type { AuthenticatedUser } from '../session.service.js';
import { GOOGLE_FLOW, GoogleAuthService } from './google-auth.service.js';

export const OAUTH_STATE_COOKIE = 'dohoun_oauth_state';
export const GOOGLE_PENDING_COOKIE = 'dohoun_google_pending';

@Public()
@ApiTags('Authentification')
@Controller('auth/google')
export class GoogleAuthController {
  private readonly logger = new Logger(GoogleAuthController.name);
  private readonly secure: boolean;
  private readonly frontendUrl: string;
  private readonly redirectUri?: string;

  constructor(
    private readonly google: GoogleAuthService,
    config: ConfigService<Env, true>,
  ) {
    this.secure = config.get('NODE_ENV', { infer: true }) === 'production';
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true }).replace(/\/$/, '');
    this.redirectUri = config.get('GOOGLE_REDIRECT_URI', { infer: true });
  }

  @Get()
  @ApiOperation({
    summary: 'Démarrer la connexion avec Google',
    description: 'Redirige le navigateur vers Google (code d’autorisation + PKCE, state, nonce).',
  })
  @ApiFoundResponse({ description: 'Redirection vers Google' })
  @ApiErrorResponses(404)
  async start(@Res() response: Response): Promise<void> {
    const { url, state } = await this.google.start();
    response.cookie(
      OAUTH_STATE_COOKIE,
      state,
      cookieOptions(this.secure, { maxAge: GOOGLE_FLOW.stateTtlSeconds * 1000 }),
    );
    response.redirect(HttpStatus.FOUND, url);
  }

  @Get('callback')
  @ApiOperation({
    summary: 'Retour de Google après authentification',
    description:
      'Compte déjà lié : session ouverte puis redirection vers l’accueil. Sinon : redirection vers la vérification du téléphone. En cas d’erreur : redirection vers la page de connexion.',
  })
  @ApiFoundResponse({ description: 'Redirection vers l’application web' })
  async callback(@Req() request: AuthenticatedRequest, @Res() response: Response): Promise<void> {
    response.clearCookie(OAUTH_STATE_COOKIE, cookieOptions(this.secure));
    try {
      if (!this.redirectUri) throw new NotFoundException();
      const callbackUrl = new URL(this.redirectUri);
      callbackUrl.search = new URL(request.originalUrl, 'http://placeholder').search;
      const browserState: unknown = request.cookies?.[OAUTH_STATE_COOKIE];
      const result = await this.google.handleCallback(
        callbackUrl,
        typeof browserState === 'string' ? browserState : undefined,
        contextOf(request),
      );
      if (result.kind === 'session') {
        setSessionCookie(response, result.session, this.secure);
        response.redirect(HttpStatus.FOUND, `${this.frontendUrl}/`);
        return;
      }
      response.cookie(
        GOOGLE_PENDING_COOKIE,
        result.pendingToken,
        cookieOptions(this.secure, { maxAge: GOOGLE_FLOW.pendingTtlSeconds * 1000 }),
      );
      response.redirect(HttpStatus.FOUND, `${this.frontendUrl}/inscription/google`);
    } catch (error) {
      this.logger.warn(`Échec de la connexion Google : ${(error as Error).message}`);
      const reason = (error as { status?: number }).status === 403 ? 'compte-suspendu' : 'google';
      response.redirect(HttpStatus.FOUND, `${this.frontendUrl}/connexion?erreur=${reason}`);
    }
  }

  @Get('pending')
  @ApiOperation({
    summary: 'Consulter l’inscription Google en attente',
    description:
      'Nom et e-mail transmis par Google, pour pré-remplir l’écran de vérification du téléphone.',
  })
  @ApiOkResponse({ description: 'Inscription en attente', standardSchema: googlePendingSchema })
  @ApiErrorResponses(404)
  async pending(@Req() request: AuthenticatedRequest) {
    const pending = await this.google.getPending(this.pendingToken(request));
    if (!pending) throw new NotFoundException('Aucune connexion Google en attente.');
    return { firstName: pending.firstName, lastName: pending.lastName, email: pending.email };
  }

  @Post('request-code')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Recevoir un code pour vérifier le téléphone après Google',
    description: 'Nécessite une connexion Google en attente (cookie posé au retour de Google).',
  })
  @ApiAcceptedResponse({
    description: 'Demande prise en compte',
    standardSchema: codeRequestAcceptedSchema,
  })
  @ApiErrorResponses(400, 429)
  requestCode(
    @Body({ schema: phoneRequestSchema }) body: { phone: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.google.requestPhoneCode(this.pendingToken(request), body.phone, contextOf(request));
  }

  @Post('complete')
  @ApiOperation({
    summary: 'Finaliser la connexion Google avec le code SMS',
    description:
      'Si le numéro a déjà un compte, le compte Google y est rattaché ; sinon un compte locataire sans mot de passe est créé. Ouvre une session.',
  })
  @ApiCreatedResponse({ description: 'Session ouverte', standardSchema: userProfileSchema })
  @ApiErrorResponses(400, 403, 409)
  async complete(
    @Body({ schema: googleCompleteSchema }) body: GoogleCompleteInput,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthenticatedUser> {
    const { user, session } = await this.google.complete(
      this.pendingToken(request),
      body,
      contextOf(request),
    );
    response.clearCookie(GOOGLE_PENDING_COOKIE, cookieOptions(this.secure));
    setSessionCookie(response, session, this.secure);
    return user;
  }

  private pendingToken(request: AuthenticatedRequest): string | undefined {
    const token: unknown = request.cookies?.[GOOGLE_PENDING_COOKIE];
    return typeof token === 'string' ? token : undefined;
  }
}
