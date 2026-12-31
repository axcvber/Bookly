import type { Database } from '@bookly/db';
import {
  DomainError,
  getPaymentPage,
  releaseHold,
  releaseHoldOnPage,
  savePaymentIntent,
  type PaymentPage,
  type PaymentToStart,
} from '@bookly/domain';
import type { Payments, PaymentState } from '@bookly/payments';
import type { PaymentResponse } from '@bookly/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { DATABASE } from '../database/database.constants.js';
import { FilesService } from '../files/files.service.js';
import { askStripe, notAvailable } from '../payments/ask-stripe.js';
import { PAYMENTS } from '../payments/payments.constants.js';

/** What customers pay online for their appointments. Only a webhook confirms a payment. */
@Injectable()
export class AppointmentPaymentsService {
  private readonly logger = new Logger(AppointmentPaymentsService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PAYMENTS) private readonly payments: Payments,
    private readonly files: FilesService,
  ) {}

  /** Safe to repeat. When Stripe does not answer, the time stays held for another attempt. */
  async start(payment: PaymentToStart): Promise<void> {
    const { id: paymentId, tenantId, stripeAccountId: accountId, amountMinor, currency } = payment;
    try {
      const { id } = await askStripe(
        this.logger,
        () =>
          this.payments.createPayment({ accountId, amountMinor, currency, tenantId, paymentId }),
        refused,
      );
      await savePaymentIntent(this.db, payment, id);
    } catch (error) {
      // It will never work, so nobody should wait for this time.
      if (error instanceof DomainError && error.code === 'STRIPE_REFUSED') {
        await releaseHold(this.db, { tenantId, now: new Date() }, paymentId, 'system');
      }
      throw error;
    }
  }

  async getPage(slug: string, id: string): Promise<PaymentResponse> {
    const found = await getPaymentPage(this.db, slug, id, new Date());
    const { state, stripeAccountId: accountId } = found;
    const { staff, ...page } = found.page;
    const answer = {
      ...{ ...page, state, stripe: null },
      staff: { name: staff.name, photoUrl: this.files.urlOf(staff.photoKey) },
    };
    if (state !== 'open' && state !== 'expired') return answer;

    // Stripe may know about a payment that we have not heard of yet.
    const atStripe = await this.fetch(found);
    if (atStripe?.status === 'succeeded' || atStripe?.status === 'processing') {
      return { ...answer, state: 'confirming' };
    }
    if (state === 'expired') return answer;
    const clientSecret = atStripe?.clientSecret;
    if (!clientSecret) throw notAvailable();
    return { ...answer, stripe: { clientSecret, accountId } };
  }

  /** The customer wants another time, or gives up. */
  release(slug: string, id: string): Promise<void> {
    return releaseHoldOnPage(this.db, slug, id, new Date());
  }

  private async fetch(payment: PaymentPage): Promise<PaymentState | undefined> {
    const { stripePaymentIntentId: id, stripeAccountId } = payment;
    if (!id) return undefined;
    return askStripe(
      this.logger,
      () => this.payments.fetchPayment(id, stripeAccountId),
      notAvailable,
    );
  }
}

const refused = () =>
  new DomainError('STRIPE_REFUSED', 'This payment is not possible. Contact the business.');
