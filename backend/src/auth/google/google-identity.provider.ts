export interface GoogleAuthorization {
  url: string;
  state: string;
  nonce: string;
  codeVerifier: string;
}

export interface GoogleProfile {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  firstName: string | null;
  lastName: string | null;
}

export abstract class GoogleIdentityProvider {
  abstract isEnabled(): boolean;
  abstract createAuthorization(): Promise<GoogleAuthorization>;
  abstract exchange(
    callbackUrl: URL,
    checks: Pick<GoogleAuthorization, 'state' | 'nonce' | 'codeVerifier'>,
  ): Promise<GoogleProfile>;
}
