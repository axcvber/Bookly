import {
  failedNotificationsResponseSchema,
  idSchema,
  type FailedNotificationsResponse,
} from '@bookly/shared';
import { Controller, Get, Param, Post } from '@nestjs/common';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { NotificationsService } from './notifications.service.js';

@Controller('businesses/:tenantId/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('failed')
  @Endpoint({
    summary: 'Emails that could not be sent, about appointments that are still to come',
    roles: ['owner', 'admin'],
    response: failedNotificationsResponseSchema,
  })
  listFailed(@Param('tenantId') tenantId: string): Promise<FailedNotificationsResponse> {
    return this.notifications.listFailed(tenantId);
  }

  @Post(':notificationId/retry')
  @Endpoint({
    summary: 'Send an email again that could not be sent',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['NOTIFICATION_NOT_FOUND'],
  })
  retry(
    @Param('tenantId') tenantId: string,
    @Param('notificationId', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.notifications.retry(tenantId, id);
  }

  @Post(':notificationId/dismiss')
  @Endpoint({
    summary: 'Take an email off the list of those that could not be sent',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['NOTIFICATION_NOT_FOUND'],
  })
  dismiss(
    @Param('tenantId') tenantId: string,
    @Param('notificationId', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.notifications.dismiss(tenantId, id);
  }
}
