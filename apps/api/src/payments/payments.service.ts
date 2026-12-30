import { createHash } from 'node:crypto';
import type { Database } from '@bookly/db';
import {
  canConnect,
  connectPaymentAccount,
  disconnectPaymentAccount,
  DomainError,
  getPaymentAccount,
  savePaymentAccountState,
  toPaymentAccountResponse,
  type Actor,
  type PaymentAccount,
} from '@bookly/domain';
import { PaymentsError, type Payments } from '@bookly/payments';
import type { OnboardingLinkResponse, PaymentAccountResponse } from '@bookly/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DATABASE } from '../database/database.constants.js';
import type { Env } from '../env.js';
import { onboardingLimit } from '../limits/limits.js';
import { LimitsService } from '../limits/limits.service.js';
import { PAYMENTS } from './payments.constants.js';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(PAYMENTS) private readonly payments: Payments,
    private readonly config: ConfigService<Env, true>,
    private readonly limits: LimitsService,
  ) {}

  async get(tenantId: string): Promise<PaymentAccountResponse> {
    return toPaymentAccountResponse(await getPaymentAccount(this.db, tenantId));
  }

  /** The link gives access to what the owner enters, so only the owner gets it. */
  async startOnboarding(actor: Actor, email: string): Promise<OnboardingLinkResponse> {
    await this.limits.count([{ name: 'onboarding', who: actor.userId, ...onboardingLimit }]);
    let account = await getPaymentAccount(this.db, actor.tenantId);
    if (canConnect(account)) account = await this.connect(actor, email, account);
    const { accountId, status, needsAction } = account;
    // Only if someone else changed the business at the same moment.
    if (!accountId || canConnect(account)) throw notAvailable();
    if (status === 'refused' || (status === 'ready' && !needsAction)) {
      throw new DomainError('PAYMENTS_SET_UP', 'Stripe needs nothing from this business.');
    }
    const url = await this.ask(() =>
      this.payments.createOnboardingLink({
        accountId,
        returnUrl: this.returnUrl(actor.tenantId),
        expiredUrl: this.returnUrl(actor.tenantId, 'expired'),
      }),
    );
    return { url };
  }

  async check(tenantId: string): Promise<PaymentAccountResponse> {
    const { accountId, ...account } = await getPaymentAccount(this.db, tenantId);
    if (!accountId || canConnect(account)) return this.get(tenantId);
    // From before the question, because the answer is at least as new as that.
    const askedAt = new Date();
    const state = await this.ask(() => this.payments.fetchAccount(accountId));
    await savePaymentAccountState(this.db, tenantId, state, askedAt);
    return this.get(tenantId);
  }

  async disconnect(actor: Actor): Promise<PaymentAccountResponse> {
    return toPaymentAccountResponse(await disconnectPaymentAccount(this.db, actor));
  }

  private async connect(
    actor: Actor,
    email: string,
    before: PaymentAccount,
  ): Promise<PaymentAccount> {
    const { country, businessName, connections } = before;
    if (!country) {
      throw new DomainError('COUNTRY_MISSING', 'Choose the country of the business first.');
    }
    const input = { businessName, email, country };
    // The same for a repeated request, so that a crash or two clicks make one account, but
    // another one after the last was closed or disconnected.
    const parts = JSON.stringify([actor.tenantId, connections, input]);
    const key = `account-${createHash('sha256').update(parts).digest('hex')}`;
    const askedAt = new Date();
    const state = await this.ask(() => this.payments.createAccount(input, key));
    return connectPaymentAccount(this.db, actor, before, state, askedAt);
  }

  private returnUrl(tenantId: string, link?: 'expired'): string {
    const url = new URL(
      '/app/settings/payments/return',
      this.config.get('WEB_URL', { infer: true }),
    );
    // Another tab may have switched the business in the meantime.
    url.searchParams.set('business', tenantId);
    if (link) url.searchParams.set('link', link);
    return url.toString();
  }

  private async ask<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (!(error instanceof PaymentsError)) throw error;
      this.logger.warn(`Stripe: ${error.code} (${error.kind})`);
      if (error.kind !== 'refused') throw notAvailable();
      throw new DomainError('STRIPE_REFUSED', 'Stripe does not accept this business.');
    }
  }
}

const notAvailable = () =>
  new DomainError('STRIPE_NOT_AVAILABLE', 'Stripe does not answer right now. Try again later.');
