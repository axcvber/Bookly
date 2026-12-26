import {
  holidayListResponseSchema,
  holidayResponseSchema,
  idSchema,
  saveTimeOffSchema,
  scheduleChangeQuerySchema,
  type HolidayListResponse,
  type HolidayResponse,
  type SaveTimeOffInput,
  type ScheduleChangeQuery,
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
  Query,
} from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { SchedulesService } from './schedules.service.js';

/** Days on which nobody works. */
@Controller('businesses/:tenantId/holidays')
export class HolidaysController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get()
  @Endpoint({
    summary: 'List the holidays of the whole business, from today on',
    roles: ['owner', 'admin'],
    response: holidayListResponseSchema,
  })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<HolidayListResponse> {
    return { holidays: await this.schedules.listHolidays({ tenantId, userId: user.id }) };
  }

  @Post()
  @Endpoint({
    summary: 'Add a holiday',
    roles: ['owner', 'admin'],
    status: HttpStatus.CREATED,
    response: holidayResponseSchema,
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'DATE_IN_PAST'],
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: saveTimeOffSchema }) input: SaveTimeOffInput,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<HolidayResponse> {
    return this.schedules.saveHoliday(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      null,
      input,
    );
  }

  @Patch(':holidayId')
  @Endpoint({
    summary: 'Change a holiday',
    roles: ['owner', 'admin'],
    response: holidayResponseSchema,
    hasInput: true,
    errors: ['OVERLAPS_APPOINTMENTS', 'TIME_OFF_NOT_FOUND', 'DATE_IN_PAST'],
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('holidayId', { schema: idSchema }) holidayId: string,
    @Body({ schema: saveTimeOffSchema }) input: SaveTimeOffInput,
    @Query({ schema: scheduleChangeQuerySchema }) { overlaps }: ScheduleChangeQuery,
  ): Promise<HolidayResponse> {
    return this.schedules.saveHoliday(
      { tenantId, userId: user.id, acceptedOverlaps: overlaps },
      holidayId,
      input,
    );
  }

  @Delete(':holidayId')
  @Endpoint({
    summary: 'Remove a holiday',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['TIME_OFF_NOT_FOUND'],
  })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('holidayId', { schema: idSchema }) holidayId: string,
  ): Promise<void> {
    return this.schedules.removeHoliday({ tenantId, userId: user.id }, holidayId);
  }
}
