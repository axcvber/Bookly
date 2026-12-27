import {
  calendarQuerySchema,
  calendarResponseSchema,
  livePassResponseSchema,
  type CalendarQuery,
  type CalendarResponse,
  type LivePassResponse,
} from '@bookly/shared';
import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { CalendarService } from './calendar.service.js';
import { LivePassService } from './live-pass.service.js';

@Controller('businesses/:tenantId/calendar')
export class CalendarController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly passes: LivePassService,
  ) {}

  @Get()
  @Endpoint({
    summary: 'The appointments and time off of up to 7 days. Staff only get their own.',
    roles: ['owner', 'admin', 'staff'],
    response: calendarResponseSchema,
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Query({ schema: calendarQuerySchema }) query: CalendarQuery,
  ): Promise<CalendarResponse> {
    return this.calendar.get({ tenantId, userId: user.id }, query);
  }

  @Post('live-pass')
  @Endpoint({
    summary: 'A pass for Realtime, to hear for a few minutes when the calendar changes.',
    roles: ['owner', 'admin', 'staff'],
    response: livePassResponseSchema,
  })
  issueLivePass(@Param('tenantId') tenantId: string): Promise<LivePassResponse> {
    return this.passes.issue(tenantId);
  }
}
