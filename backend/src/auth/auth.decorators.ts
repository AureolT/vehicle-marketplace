import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { ApiCookieAuth, ApiExtension } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/client.js';
import type { AuthenticatedUser } from './session.service.js';

export const IS_PUBLIC = 'auth:isPublic';
export const REQUIRED_ROLES = 'auth:requiredRoles';

export const IDENTIFY_VIEWER = 'auth:identifyViewer';

export const Public = () => SetMetadata(IS_PUBLIC, true);

// Route publique qui reconnaît le compte connecté s'il y en a un (par exemple pour montrer « Signalé ») ;
// une session absente ou expirée ne la refuse pas.
export const PublicWithViewer = () =>
  applyDecorators(SetMetadata(IS_PUBLIC, true), SetMetadata(IDENTIFY_VIEWER, true));

export const Roles = (...roles: Role[]) =>
  applyDecorators(
    SetMetadata(REQUIRED_ROLES, roles),
    ApiCookieAuth(),
    ApiExtension('x-required-roles', roles),
  );

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  sessionToken?: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new Error('CurrentUser utilisé sur une route publique');
    return request.user;
  },
);

export const Viewer = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser | null =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user ?? null,
);
