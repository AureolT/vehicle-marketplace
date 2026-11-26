export const SESSION_COOKIE = 'dohoun_session';

export const SESSION_POLICY = {
  ttlDays: 30,
  touchIntervalSeconds: 5 * 60,
} as const;

export const LOGIN_POLICY = {
  maxFailuresPerAccount: 5,
  maxFailuresPerIp: 30,
  windowSeconds: 15 * 60,
} as const;

export const SIGNUP_POLICY = {
  maxPerIpPerHour: 10,
} as const;
