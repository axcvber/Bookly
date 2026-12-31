import {
  availabilityQuerySchema,
  availabilityResponseSchema,
  bookedResponseSchema,
  bookingPageResponseSchema,
  bookingSchema,
  idSchema,
  paymentResponseSchema,
  type AvailabilityInput,
  type AvailabilityResponse,
  type BookedResponse,
  type BookingInput,
  type BookingPageResponse,
  type PaymentResponse,
} from '@bookly/shared';
import { Body, Controller, Get, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { AppointmentPaymentsService } from './appointment-payments.service.js';
import { BookingService } from './booking.service.js';

/** For customers, without a login. What it answers is public. */
@Controller('public/businesses/:slug')
export class BookingController {
  constructor(
    private readonly booking: BookingService,
    private readonly payments: AppointmentPaymentsService,
  ) {}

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
    summary: 'Book a free time, or hold it for ten minutes until the customer has paid online',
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
      ...(['PAYMENTS_NOT_READY', 'STRIPE_REFUSED', 'STRIPE_NOT_AVAILABLE'] as const),
    ],
  })
  book(
    @Param('slug') slug: string,
    @Body({ schema: bookingSchema }) input: BookingInput,
  ): Promise<BookedResponse> {
    return this.booking.book(slug, input);
  }

  @Get('payments/:paymentId')
  @Endpoint({
    summary: 'What a customer has to pay for a time that is held, and whether it is booked',
    isPublic: true,
    limit: 'pay',
    response: paymentResponseSchema,
    errors: ['BUSINESS_NOT_FOUND', 'PAYMENT_NOT_FOUND', 'STRIPE_NOT_AVAILABLE'],
  })
  getPayment(
    @Param('slug') slug: string,
    @Param('paymentId', { schema: idSchema }) paymentId: string,
  ): Promise<PaymentResponse> {
    return this.payments.getPage(slug, paymentId);
  }

  @Post('payments/:paymentId/release')
  @Endpoint({
    summary: 'Give the held time back without paying. Safe to repeat',
    isPublic: true,
    limit: 'change',
    errors: ['BUSINESS_NOT_FOUND', 'PAYMENT_NOT_FOUND'],
  })
  release(
    @Param('slug') slug: string,
    @Param('paymentId', { schema: idSchema }) paymentId: string,
  ): Promise<void> {
    return this.payments.release(slug, paymentId);
  }
}
