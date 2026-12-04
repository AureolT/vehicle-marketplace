import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Logger,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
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
  type GoogleCompleteInput,
  type GoogleStartQuery,
  googleCompleteSchema,
  googleStartQuerySchema,
  googlePendingSchema,
  userProfileSchema,
} from '../auth.schemas.js';
import { cookieOptions, setSessionCookie } from '../session-cookie.js';
import type { AuthenticatedUser } from '../session.service.js';
import { GOOGLE_FLOW, GoogleAuthService, GoogleCallbackError } from './google-auth.service.js';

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
    description:
      'Redirige le navigateur vers Google (code d’autorisation + PKCE, state, nonce). Après la connexion, le navigateur revient sur `suite` (adresse du site uniquement), par défaut /compte. Bêta fermée : `invitation` (ou `invitationPhone`, numéro invité par une agence) n’est utilisé que si la connexion crée un compte.',
  })
  @ApiFoundResponse({ description: 'Redirection vers Google' })
  @ApiErrorResponses(404)
  async start(
    @Query({ schema: googleStartQuerySchema }) query: GoogleStartQuery,
    @Res() response: Response,
  ): Promise<void> {
    const { url, state } = await this.google.start(query.suite, {
      code: query.invitation,
      phone: query.invitationPhone,
    });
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
      'Compte déjà lié, ou nouvelle adresse avec prénom et nom fournis par Google : session ouverte puis redirection vers la page demandée au départ, par défaut /compte (`?notification=connexion-google` ou `bienvenue-google`). Prénom ou nom manquant : redirection vers l’écran qui les demande. Adresse déjà utilisée par un compte Dohoun, adresse non vérifiée par Google, compte lié dont l’adresse (différente) n’est pas confirmée, compte suspendu, bêta fermée sans code valable ou autre erreur : redirection vers la page de connexion avec `erreur=email-existant`, `email-non-verifie`, `email-non-confirme`, `compte-suspendu`, `invitation-requise`, `invitation-invalide`, `trop-de-tentatives` ou `google`.',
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
        const target = new URL(result.returnPath, `${this.frontendUrl}/`);
        target.searchParams.set(
          'notification',
          result.created ? 'bienvenue-google' : 'connexion-google',
        );
        response.redirect(HttpStatus.FOUND, target.toString());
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
      const reason = error instanceof GoogleCallbackError ? error.reason : 'google';
      response.redirect(HttpStatus.FOUND, `${this.frontendUrl}/connexion?erreur=${reason}`);
    }
  }

  @Get('pending')
  @ApiOperation({
    summary: 'Consulter l’inscription Google en attente',
    description:
      'Nom et e-mail transmis par Google, pour pré-remplir l’écran qui demande le prénom et le nom manquants.',
  })
  @ApiOkResponse({ description: 'Inscription en attente', standardSchema: googlePendingSchema })
  @ApiErrorResponses(404)
  async pending(@Req() request: AuthenticatedRequest) {
    const pending = await this.google.getPending(this.pendingToken(request));
    if (!pending) throw new NotFoundException('Aucune connexion Google en attente.');
    return { firstName: pending.firstName, lastName: pending.lastName, email: pending.email };
  }

  @Post('complete')
  @ApiOperation({
    summary: 'Finaliser l’inscription avec Google',
    description:
      'Quand Google n’a pas fourni le prénom ou le nom : crée le compte locataire sans mot de passe, avec l’adresse vérifiée par Google, et ouvre une session. 409 si l’adresse appartient déjà à un compte ; bêta fermée : 400 (`INVITATION_INVALID`) si le code donné au départ n’est plus valable.',
  })
  @ApiCreatedResponse({ description: 'Session ouverte', standardSchema: userProfileSchema })
  @ApiErrorResponses(400, 409, 429)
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
