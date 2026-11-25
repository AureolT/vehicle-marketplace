import { Body, Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { contextOf } from '../auth/auth.controller.js';
import { type AuthenticatedRequest, CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  type AdminUserListQuery,
  adminUserListQuerySchema,
  adminUserPageSchema,
  adminUserSchema,
  type UpdateUserStatusInput,
  updateUserStatusSchema,
  userIdParamSchema,
} from './admin.schemas.js';
import { AdminUsersService } from './admin-users.service.js';

@ApiTags('Administration')
@Roles('ADMIN')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les comptes',
    description: 'Rôle requis : ADMIN. Pagination par curseur, du plus récent au plus ancien.',
  })
  @ApiOkResponse({ description: 'Page de comptes', standardSchema: adminUserPageSchema })
  @ApiErrorResponses(400, 401, 403)
  list(@Query({ schema: adminUserListQuerySchema }) query: AdminUserListQuery) {
    return this.users.list(query);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Suspendre ou réactiver un compte',
    description:
      'Rôle requis : ADMIN. Une suspension ferme toutes les sessions du compte. Motif obligatoire, conservé dans le journal d’audit. Impossible sur son propre compte.',
  })
  @ApiParam({ name: 'id', description: 'Identifiant du compte', format: 'uuid' })
  @ApiOkResponse({ description: 'Compte mis à jour', standardSchema: adminUserSchema })
  @ApiErrorResponses(400, 401, 403, 404)
  setStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id', { schema: userIdParamSchema }) id: string,
    @Body({ schema: updateUserStatusSchema }) body: UpdateUserStatusInput,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.users.setStatus(admin, id, body, contextOf(request));
  }
}
