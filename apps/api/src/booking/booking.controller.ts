import {
  availabilityQuerySchema,
  availabilityResponseSchema,
  bookedResponseSchema,
  bookingPageResponseSchema,
  bookingSchema,
  type AvailabilityInput,
  type AvailabilityResponse,
  type BookedResponse,
  type BookingInput,
  type BookingPageResponse,
} from '@bookly/shared';
import { Body, Controller, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { BookingService } from './booking.service.js';

/** For customers, without a login. What it answers is public. */
@Controller('public/businesses/:slug')
export class BookingController {
  constructor(private readonly booking: BookingService) {}

  @Get()
  @Endpoint({
    summary: 'What the booking page shows: the business, its services and who offers them',
    isPublic: true,
    limit: 'page',
    response: bookingPageResponseSchema,
    errors: ['BUSINESS_NOT_FOUND'],
  })
  getPage(@Param('slug') slug: string): Promise<BookingPageResponse> {
    return this.booking.getPage(slug);
  }

  @Get('availability')
  @Endpoint({
    summary: 'Free start times of up to 14 days, or the next date that has some',
    isPublic: true,
    limit: 'times',
    response: availabilityResponseSchema,
    hasInput: true,
    errors: ['BUSINESS_NOT_FOUND', 'SERVICE_NOT_FOUND', 'ONLINE_BOOKING_OFF'],
  })
  findTimes(
    @Param('slug') slug: string,
    @Query({ schema: availabilityQuerySchema }) query: AvailabilityInput,
  ): Promise<AvailabilityResponse> {
    return this.booking.findTimes(slug, query);
  }

  @Post('appointments')
  @Endpoint({
    summary: 'Book a free time',
    isPublic: true,
    limit: 'book',
    status: HttpStatus.CREATED,
    response: bookedResponseSchema,
    hasInput: true,
    errors: [
      ...(['BUSINESS_NOT_FOUND', 'SERVICE_NOT_FOUND', 'SLOT_TAKEN'] as const),
      ...([
        'PRICE_CHANGED',
        'IDEMPOTENCY_KEY_REUSED',
        'TOO_MANY_BOOKINGS',
        'ONLINE_BOOKING_OFF',
      ] as const),
    ],
  })
  book(
    @Param('slug') slug: string,
    @Body({ schema: bookingSchema }) input: BookingInput,
  ): Promise<BookedResponse> {
    return this.booking.book(slug, input);
  }
}
