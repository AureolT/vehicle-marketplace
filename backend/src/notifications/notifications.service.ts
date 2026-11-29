import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Notification, NotificationType, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationEmailQueue } from './notification-email.queue.js';
import type { NotificationListQuery } from './notifications.schemas.js';

export interface NewNotification {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  email?: boolean;
}

export const toNotificationDto = (notification: Notification) => ({
  id: notification.id,
  type: notification.type,
  title: notification.title,
  body: notification.body,
  link: notification.link,
  readAt: notification.readAt,
  createdAt: notification.createdAt,
});

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: NotificationEmailQueue,
  ) {}

  async notify(input: NewNotification) {
    const notification = await this.record(input);
    if (input.email !== false) await this.scheduleEmail(notification.id);
    return notification;
  }

  // Dans la transaction de l'action métier : la notification existe si et seulement si l'action a abouti.
  record({ email: _email, ...data }: NewNotification, tx: Prisma.TransactionClient = this.prisma) {
    return tx.notification.create({ data });
  }

  // Après validation de la transaction. La notification dans l'application est déjà enregistrée : une
  // file indisponible ne doit pas faire échouer l'action qui l'a déclenchée.
  async scheduleEmail(notificationId: string): Promise<void> {
    await this.emails
      .enqueue(notificationId)
      .catch((error: Error) =>
        this.logger.error(
          `E-mail de la notification ${notificationId} non planifié : ${error.message}`,
        ),
      );
  }

  async list(userId: string, { limit, cursor }: NotificationListQuery) {
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...(cursor ? { id: { lt: cursor } } : {}) },
        orderBy: { id: 'desc' },
        take: limit + 1,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    const page = rows.slice(0, limit);
    return {
      data: page.map(toNotificationDto),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
      unreadCount,
    };
  }

  async markRead(userId: string, notificationId: string): Promise<void> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (count === 0) {
      const exists = await this.prisma.notification.count({
        where: { id: notificationId, userId },
      });
      if (!exists) throw new NotFoundException('Notification introuvable.');
    }
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
