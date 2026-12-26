import {
  dateSchema,
  idSchema,
  saveHoursSchema,
  saveOverrideSchema,
  saveTimeOffSchema,
  scheduleChangeQuerySchema,
  scheduleResponseSchema,
  timeOffResponseSchema,
  type SaveHoursInput,
  type SaveOverrideInput,
  type SaveTimeOffInput,
  type ScheduleChangeQuery,
  type ScheduleResponse,
  type TimeOffResponse,
} from '@bookly/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { SchedulesService } from './schedules.service.js';

/** When one person works. Routes that are open to staff only give them their own. */
@Controller('businesses/:tenantId/staff/:staffId')
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get('schedule')
  @Endpoint({
    summary: 'Weekly hours, overrides, time off and holidays of someone, from today on',
    roles: ['owner', 'admin', 'staff'],
    response: scheduleResponseSchema,
    hasInput: true,
    errors: ['STAFF_NOT_FOUND'],
  })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
  ): Promise<ScheduleResponse> {
    return this.schedules.get({ tenantId, userId: user.id }, staffId);
  }

  @Put('hours')
  @Endpoint({
    summary: 'Replace the weekly hours. Breaks are the gaps between the times of a day',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'STAFF_NOT_FOUND'],
  })
  setHours(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Body({ schema: saveHoursSchema }) { hours }: SaveHoursInput,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<void> {
    return this.schedules.setHours(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      staffId,
      hours,
    );
  }

  @Put('overrides/:date')
  @Endpoint({
    summary: 'Set other hours for one date, or none for a free day',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'STAFF_NOT_FOUND', 'DATE_IN_PAST'],
  })
  setOverride(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Param('date', { schema: dateSchema }) date: string,
    @Body({ schema: saveOverrideSchema }) { shifts }: SaveOverrideInput,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<void> {
    return this.schedules.setOverride(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      staffId,
      date,
      shifts,
    );
  }

  @Delete('overrides/:date')
  @Endpoint({
    summary: 'Go back to the weekly hours on one date',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'STAFF_NOT_FOUND'],
  })
  removeOverride(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Param('date', { schema: dateSchema }) date: string,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<void> {
    return this.schedules.removeOverride(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      staffId,
      date,
    );
  }

  @Post('time-off')
  @Endpoint({
    summary: 'Add time off. From people with the role staff it is a request',
    roles: ['owner', 'admin', 'staff'],
    status: HttpStatus.CREATED,
    response: timeOffResponseSchema,
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'STAFF_NOT_FOUND', 'DATE_IN_PAST'],
  })
  addTimeOff(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Body({ schema: saveTimeOffSchema }) input: SaveTimeOffInput,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<TimeOffResponse> {
    return this.schedules.addTimeOff(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      staffId,
      input,
    );
  }

  @Patch('time-off/:timeOffId')
  @Endpoint({
    summary: 'Change time off, which also approves it',
    roles: ['owner', 'admin'],
    response: timeOffResponseSchema,
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'TIME_OFF_NOT_FOUND', 'DATE_IN_PAST'],
  })
  updateTimeOff(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Param('timeOffId', { schema: idSchema }) timeOffId: string,
    @Body({ schema: saveTimeOffSchema }) input: SaveTimeOffInput,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<TimeOffResponse> {
    const actor = { tenantId, userId: user.id, acceptedOverlaps: overlaps };
    return this.schedules.updateTimeOff(actor, { staffId, timeOffId }, input);
  }

  @Delete('time-off/:timeOffId')
  @Endpoint({
    summary: 'Remove time off. People with the role staff only until it is approved',
    roles: ['owner', 'admin', 'staff'],
    hasInput: true,
    errors: ['STAFF_NOT_FOUND', 'TIME_OFF_NOT_FOUND', 'TIME_OFF_DECIDED'],
  })
  removeTimeOff(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('staffId', { schema: idSchema }) staffId: string,
    @Param('timeOffId', { schema: idSchema }) timeOffId: string,
  ): Promise<void> {
    return this.schedules.removeTimeOff({ tenantId, userId: user.id }, { staffId, timeOffId });
  }
}
