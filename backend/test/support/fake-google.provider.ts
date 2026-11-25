import { randomUUID } from 'node:crypto';
import {
  type GoogleAuthorization,
  GoogleIdentityProvider,
  type GoogleProfile,
} from '../../src/auth/google/google-identity.provider.js';

export const VALID_GOOGLE_CODE = 'code-google-valide';

export class FakeGoogleProvider extends GoogleIdentityProvider {
  enabled = true;
  profile: GoogleProfile = {
    subject: 'google-sub-123',
    email: 'aicha@gmail.com',
    emailVerified: true,
    firstName: 'Aïcha',
    lastName: 'Dossou',
  };

  isEnabled(): boolean {
    return this.enabled;
  }

  async createAuthorization(): Promise<GoogleAuthorization> {
    const state = randomUUID();
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      state,
      nonce: randomUUID(),
      codeVerifier: randomUUID(),
    };
  }

  async exchange(callbackUrl: URL): Promise<GoogleProfile> {
    if (callbackUrl.searchParams.get('code') !== VALID_GOOGLE_CODE) {
      throw new Error('invalid_grant');
    }
    return { ...this.profile };
  }
}
