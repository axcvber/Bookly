import {
  idSchema,
  scheduleChangeQuerySchema,
  timeOffRequestListResponseSchema,
  type ScheduleChangeQuery,
  type TimeOffRequestListResponse,
} from '@bookly/shared';
import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { SchedulesService } from './schedules.service.js';

/** What people with the role staff asked for. */
@Controller('businesses/:tenantId/time-off')
export class TimeOffRequestsController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get('requests')
  @Endpoint({
    summary: 'List the time off that waits for a decision',
    roles: ['owner', 'admin'],
    response: timeOffRequestListResponseSchema,
  })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<TimeOffRequestListResponse> {
    return { requests: await this.schedules.listRequests({ tenantId, userId: user.id }) };
  }

  @Post(':timeOffId/approve')
  @Endpoint({
    summary: 'Approve requested time off',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'TIME_OFF_NOT_FOUND', 'TIME_OFF_DECIDED'],
  })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('timeOffId', { schema: idSchema }) timeOffId: string,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<void> {
    return this.schedules.decide(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      timeOffId,
      'approved',
    );
  }

  @Post(':timeOffId/decline')
  @Endpoint({
    summary: 'Decline requested time off',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['TIME_OFF_NOT_FOUND', 'TIME_OFF_DECIDED'],
  })
  decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('timeOffId', { schema: idSchema }) timeOffId: string,
  ): Promise<void> {
    return this.schedules.decide({ tenantId, userId: user.id }, timeOffId, 'declined');
  }
}
