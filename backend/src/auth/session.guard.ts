import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '../generated/prisma/client.js';
import {
  type AuthenticatedRequest,
  IDENTIFY_VIEWER,
  IS_PUBLIC,
  REQUIRED_ROLES,
} from './auth.decorators.js';
import { SESSION_COOKIE } from './auth.constants.js';
import { SessionService } from './session.service.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token: unknown = request.cookies?.[SESSION_COOKIE];
    if (isPublic) {
      const identify = this.reflector.getAllAndOverride<boolean | undefined>(IDENTIFY_VIEWER, [
        context.getHandler(),
        context.getClass(),
      ]);
      if (identify && typeof token === 'string') {
        request.user = (await this.sessions.authenticate(token)) ?? undefined;
      }
      return true;
    }

    const user = typeof token === 'string' ? await this.sessions.authenticate(token) : null;
    if (!user) throw new UnauthorizedException('Authentification requise.');

    request.user = user;
    request.sessionToken = token as string;

    const requiredRoles = this.reflector.getAllAndOverride<Role[] | undefined>(REQUIRED_ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRoles?.length && !requiredRoles.some((role) => user.roles.includes(role))) {
      throw new ForbiddenException('Vous n’avez pas les droits nécessaires pour cette action.');
    }
    return true;
  }
}
