import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/session.service.js';
import { ApiErrorResponses } from '../common/http/api-error-responses.decorator.js';
import {
  notificationIdParamSchema,
  type NotificationListQuery,
  notificationListQuerySchema,
  notificationPageSchema,
} from './notifications.schemas.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiCookieAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister mes notifications',
    description:
      'Du plus récent au plus ancien, avec le nombre total de notifications non lues. Pagination par curseur.',
  })
  @ApiOkResponse({ description: 'Page de notifications', standardSchema: notificationPageSchema })
  @ApiErrorResponses(400, 401)
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: notificationListQuerySchema }) query: NotificationListQuery,
  ) {
    return this.notifications.list(user.id, query);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Marquer toutes mes notifications comme lues' })
  @ApiNoContentResponse({ description: 'Notifications marquées comme lues' })
  @ApiErrorResponses(401)
  async readAll(@CurrentUser() user: AuthenticatedUser) {
    await this.notifications.markAllRead(user.id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', description: 'Identifiant de la notification', format: 'uuid' })
  @ApiOperation({
    summary: 'Marquer une notification comme lue',
    description: 'Sans effet si elle l’est déjà. 404 pour la notification d’un autre compte.',
  })
  @ApiNoContentResponse({ description: 'Notification marquée comme lue' })
  @ApiErrorResponses(400, 401, 404)
  async read(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: notificationIdParamSchema }) id: string,
  ) {
    await this.notifications.markRead(user.id, id);
  }
}
