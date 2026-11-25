import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as oidc from 'openid-client';
import type { Env } from '../../config/env.schema.js';
import {
  type GoogleAuthorization,
  GoogleIdentityProvider,
  type GoogleProfile,
} from './google-identity.provider.js';

const GOOGLE_ISSUER = new URL('https://accounts.google.com');

@Injectable()
export class OpenIdGoogleProvider extends GoogleIdentityProvider {
  private readonly clientId?: string;
  private readonly clientSecret?: string;
  private readonly redirectUri?: string;
  private configuration?: Promise<oidc.Configuration>;

  constructor(config: ConfigService<Env, true>) {
    super();
    this.clientId = config.get('GOOGLE_CLIENT_ID', { infer: true });
    this.clientSecret = config.get('GOOGLE_CLIENT_SECRET', { infer: true });
    this.redirectUri = config.get('GOOGLE_REDIRECT_URI', { infer: true });
  }

  isEnabled(): boolean {
    return Boolean(this.clientId && this.clientSecret && this.redirectUri);
  }

  async createAuthorization(): Promise<GoogleAuthorization> {
    const configuration = await this.getConfiguration();
    const state = oidc.randomState();
    const nonce = oidc.randomNonce();
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const url = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.redirectUri as string,
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return { url: url.href, state, nonce, codeVerifier };
  }

  async exchange(
    callbackUrl: URL,
    checks: Pick<GoogleAuthorization, 'state' | 'nonce' | 'codeVerifier'>,
  ): Promise<GoogleProfile> {
    const tokens = await oidc.authorizationCodeGrant(await this.getConfiguration(), callbackUrl, {
      expectedState: checks.state,
      expectedNonce: checks.nonce,
      pkceCodeVerifier: checks.codeVerifier,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    if (!claims?.sub) throw new Error('Jeton Google sans identifiant');
    const text = (value: unknown) =>
      typeof value === 'string' && value.trim() ? value.trim() : null;
    return {
      subject: claims.sub,
      email: text(claims.email)?.toLowerCase() ?? null,
      emailVerified: claims.email_verified === true,
      firstName: text(claims.given_name),
      lastName: text(claims.family_name),
    };
  }

  private getConfiguration(): Promise<oidc.Configuration> {
    this.configuration ??= oidc
      .discovery(
        GOOGLE_ISSUER,
        this.clientId as string,
        undefined,
        oidc.ClientSecretPost(this.clientSecret),
      )
      .catch((error: unknown) => {
        this.configuration = undefined;
        throw error;
      });
    return this.configuration;
  }
}
