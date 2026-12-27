import {
  availabilityResponseSchema,
  bookingChoicesResponseSchema,
  idSchema,
  manualBookingResponseSchema,
  manualBookingSchema,
  manualMoveSchema,
  manualTimesQuerySchema,
  type AvailabilityResponse,
  type BookingChoicesResponse,
  type ManualBookingInput,
  type ManualBookingResponse,
  type ManualMoveInput,
  type ManualTimesQuery,
} from '@bookly/shared';
import { Body, Controller, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { AppointmentsService } from './appointments.service.js';

/** What people do by hand. Those with the role staff only with their own appointments. */
@Controller('businesses/:tenantId/appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get('choices')
  @Endpoint({
    summary: 'The services and people for a new appointment',
    roles: ['owner', 'admin', 'staff'],
    response: bookingChoicesResponseSchema,
  })
  listChoices(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<BookingChoicesResponse> {
    return this.appointments.listChoices({ tenantId, userId: user.id });
  }

  @Get('times')
  @Endpoint({
    summary: 'Free start times of up to 14 days, without the limits for customers',
    roles: ['owner', 'admin', 'staff'],
    response: availabilityResponseSchema,
    hasInput: true,
    errors: ['SERVICE_NOT_FOUND', 'STAFF_NOT_FOUND', 'APPOINTMENT_NOT_FOUND'],
  })
  findTimes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Query({ schema: manualTimesQuerySchema }) query: ManualTimesQuery,
  ): Promise<AvailabilityResponse> {
    return this.appointments.findTimes({ tenantId, userId: user.id }, query);
  }

  @Post()
  @Endpoint({
    summary: 'Book for a customer. Safe to repeat with the same idempotency key.',
    roles: ['owner', 'admin', 'staff'],
    status: HttpStatus.CREATED,
    response: manualBookingResponseSchema,
    hasInput: true,
    errors: [
      ...(['SERVICE_NOT_FOUND', 'STAFF_NOT_FOUND', 'CUSTOMER_NOT_FOUND', 'DATE_IN_PAST'] as const),
      ...(['TIME_IN_PAST', 'TIME_DOES_NOT_EXIST', 'SLOT_TAKEN', 'OUTSIDE_WORKING_TIME'] as const),
      ...(['PRICE_CHANGED', 'IDEMPOTENCY_KEY_REUSED'] as const),
    ],
  })
  book(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: manualBookingSchema }) input: ManualBookingInput,
  ): Promise<ManualBookingResponse> {
    return this.appointments.book({ tenantId, userId: user.id }, input);
  }

  @Post(':appointmentId/move')
  @Endpoint({
    summary: 'Move an appointment to another time or person',
    roles: ['owner', 'admin', 'staff'],
    hasInput: true,
    errors: [
      ...(['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE', 'STAFF_NOT_FOUND'] as const),
      ...(['DATE_IN_PAST', 'TIME_IN_PAST', 'TIME_DOES_NOT_EXIST', 'SLOT_TAKEN'] as const),
      ...(['OUTSIDE_WORKING_TIME'] as const),
    ],
  })
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('appointmentId', { schema: idSchema }) id: string,
    @Body({ schema: manualMoveSchema }) input: ManualMoveInput,
  ): Promise<void> {
    return this.appointments.move({ tenantId, userId: user.id }, id, input);
  }

  @Post(':appointmentId/cancel')
  @Endpoint({
    summary: 'Cancel an appointment, free of charge for the customer',
    roles: ['owner', 'admin', 'staff'],
    hasInput: true,
    errors: ['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE'],
  })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('appointmentId', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.appointments.cancel({ tenantId, userId: user.id }, id);
  }

  @Post(':appointmentId/no-show')
  @Endpoint({
    summary: 'Say that the customer did not come, from the start of the appointment on',
    roles: ['owner', 'admin', 'staff'],
    hasInput: true,
    errors: ['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE'],
  })
  markNoShow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('appointmentId', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.appointments.markNoShow({ tenantId, userId: user.id }, id);
  }

  @Post(':appointmentId/undo-no-show')
  @Endpoint({
    summary: 'Take a no-show back that was a mistake',
    roles: ['owner', 'admin', 'staff'],
    hasInput: true,
    errors: ['APPOINTMENT_NOT_FOUND', 'APPOINTMENT_NOT_CHANGEABLE', 'SLOT_TAKEN'],
  })
  undoNoShow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('appointmentId', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.appointments.undoNoShow({ tenantId, userId: user.id }, id);
  }
}
