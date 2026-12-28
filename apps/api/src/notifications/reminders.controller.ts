import { remindersSchema, type Reminders } from '@bookly/shared';
import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { NotificationsService } from './notifications.service.js';

@Controller('businesses/:tenantId/reminders')
export class RemindersController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Endpoint({
    summary: 'Get how long before an appointment customers get reminders',
    roles: ['owner', 'admin'],
    response: remindersSchema,
  })
  get(@Param('tenantId') tenantId: string): Promise<Reminders> {
    return this.notifications.getReminders(tenantId);
  }

  @Put()
  @Endpoint({
    summary: 'Change the reminders of new and moved appointments',
    roles: ['owner', 'admin'],
    response: remindersSchema,
    hasInput: true,
  })
  set(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: remindersSchema }) input: Reminders,
  ): Promise<Reminders> {
    return this.notifications.setReminders({ tenantId, userId: user.id }, input);
  }
}
