import {
  availabilityResponseSchema,
  manageResponseSchema,
  moveAppointmentSchema,
  moveAvailabilityQuerySchema,
  type AvailabilityResponse,
  type ManageResponse,
  type MoveAppointmentInput,
  type MoveAvailabilityInput,
} from '@bookly/shared';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { ManageService } from './manage.service.js';

/** For whoever has the link of an appointment. The token is a secret: never log it. */
@Controller('public/appointments/:token')
export class ManageController {
  constructor(private readonly manage: ManageService) {}

  @Get()
  @Endpoint({
    summary: 'What was booked, and what the customer can still change',
    isPublic: true,
    limit: 'page',
    response: manageResponseSchema,
    errors: ['APPOINTMENT_NOT_FOUND'],
  })
  get(@Param('token') token: string): Promise<ManageResponse> {
    return this.manage.get(token);
  }

  @Get('availability')
  @Endpoint({
    summary: 'Free start times to move it to, of up to 14 days, or the next date that has some',
    isPublic: true,
    limit: 'times',
    response: availabilityResponseSchema,
    hasInput: true,
    errors: ['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE'],
  })
  findTimes(
    @Param('token') token: string,
    @Query({ schema: moveAvailabilityQuerySchema }) query: MoveAvailabilityInput,
  ): Promise<AvailabilityResponse> {
    return this.manage.findTimes(token, query);
  }

  @Post('cancel')
  @Endpoint({
    summary: 'Cancel it, until it starts. Safe to repeat',
    isPublic: true,
    limit: 'change',
    errors: ['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE'],
  })
  cancel(@Param('token') token: string): Promise<void> {
    return this.manage.cancel(token);
  }

  @Post('move')
  @Endpoint({
    summary: 'Move it to a free time, also of someone else. Safe to repeat',
    isPublic: true,
    limit: 'change',
    hasInput: true,
    errors: ['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE', 'SLOT_TAKEN'],
  })
  move(
    @Param('token') token: string,
    @Body({ schema: moveAppointmentSchema }) input: MoveAppointmentInput,
  ): Promise<void> {
    return this.manage.move(token, input);
  }
}
