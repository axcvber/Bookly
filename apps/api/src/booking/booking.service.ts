import type { Database } from '@bookly/db';
import {
  bookOnPage,
  findTimes,
  getBookingPage,
  previewBookingPage,
  previewTimes,
  type BookingPage,
} from '@bookly/domain';
import type {
  AvailabilityInput,
  AvailabilityResponse,
  BookedResponse,
  BookingInput,
  BookingPageResponse,
} from '@bookly/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DATABASE } from '../database/database.constants.js';
import type { Env } from '../env.js';
import { FilesService } from '../files/files.service.js';
import { AppointmentPaymentsService } from './appointment-payments.service.js';

@Injectable()
export class BookingService {
  private readonly linkSecret: string;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly files: FilesService,
    private readonly payments: AppointmentPaymentsService,
    config: ConfigService<Env, true>,
  ) {
    this.linkSecret = config.get('BOOKING_LINK_SECRET', { infer: true });
  }

  async getPage(slug: string): Promise<BookingPageResponse> {
    return this.withImages(await getBookingPage(this.db, slug, new Date()));
  }

  async preview(tenantId: string): Promise<BookingPageResponse> {
    return this.withImages(await previewBookingPage(this.db, tenantId, new Date()));
  }

  previewTimes(tenantId: string, query: AvailabilityInput): Promise<AvailabilityResponse> {
    return previewTimes(this.db, tenantId, query, new Date());
  }

  private withImages({ logoKey, coverKey, staff, ...page }: BookingPage): BookingPageResponse {
    return {
      ...page,
      logoUrl: this.files.urlOf(logoKey),
      coverUrl: this.files.urlOf(coverKey),
      staff: staff.map((person) => this.withPhoto(person)),
    };
  }

  findTimes(slug: string, query: AvailabilityInput): Promise<AvailabilityResponse> {
    return findTimes(this.db, slug, query, new Date());
  }

  async book(slug: string, input: BookingInput): Promise<BookedResponse> {
    const context = { now: new Date(), linkSecret: this.linkSecret };
    const { booked, payment } = await bookOnPage(this.db, slug, input, context);
    if (payment) await this.payments.start(payment);
    return { ...booked, staff: this.withPhoto(booked.staff) };
  }

  private withPhoto<T extends { photoKey: string | null }>({ photoKey, ...person }: T) {
    return { ...person, photoUrl: this.files.urlOf(photoKey) };
  }
}
