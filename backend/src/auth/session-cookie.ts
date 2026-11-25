import type { CookieOptions, Response } from 'express';
import { SESSION_COOKIE } from './auth.constants.js';

export function cookieOptions(secure: boolean, extra: CookieOptions = {}): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'lax', path: '/', ...extra };
}

export function setSessionCookie(
  response: Response,
  session: { token: string; expiresAt: Date },
  secure: boolean,
): void {
  response.cookie(
    SESSION_COOKIE,
    session.token,
    cookieOptions(secure, { expires: session.expiresAt }),
  );
}
