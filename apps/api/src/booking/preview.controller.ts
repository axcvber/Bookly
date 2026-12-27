import {
  availabilityQuerySchema,
  availabilityResponseSchema,
  bookingPageResponseSchema,
  type AvailabilityInput,
  type AvailabilityResponse,
  type BookingPageResponse,
} from '@bookly/shared';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { BookingService } from './booking.service.js';

/** What customers will see, before online booking is on. */
@Controller('businesses/:tenantId/booking-page')
export class PreviewController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  @Endpoint({
    summary: 'Preview the booking page',
    roles: ['owner', 'admin'],
    response: bookingPageResponseSchema,
  })
  getPage(@Param('tenantId') tenantId: string): Promise<BookingPageResponse> {
    return this.booking.preview(tenantId);
  }

  @Get('availability')
  @Endpoint({
    summary: 'Preview the free start times of up to 14 days',
    roles: ['owner', 'admin'],
    response: availabilityResponseSchema,
    hasInput: true,
    errors: ['SERVICE_NOT_FOUND'],
  })
  findTimes(
    @Param('tenantId') tenantId: string,
    @Query({ schema: availabilityQuerySchema }) query: AvailabilityInput,
  ): Promise<AvailabilityResponse> {
    return this.booking.previewTimes(tenantId, query);
  }
}
