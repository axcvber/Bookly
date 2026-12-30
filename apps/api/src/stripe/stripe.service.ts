import type { Database, StripeEventSource } from '@bookly/db';
import { DomainError } from '@bookly/domain';
import {
  PROCESS_STRIPE_EVENT,
  STRIPE_EVENTS_QUEUE,
  stripeEventSchema,
  type StripeEventJob,
  type WebhookResponse,
} from '@bookly/shared';
import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { Stripe } from 'stripe';
import { DATABASE } from '../database/database.constants.js';
import type { Env } from '../env.js';

// Works without an API key, which the whole client would need.
const signatures = Stripe.webhooks.signature;
if (!signatures) throw new Error('The Stripe library cannot check signatures');
const verifyHeader = signatures.verifyHeader.bind(signatures);

const MAX_WAIT_MS = 500;

@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  private readonly secrets: Record<StripeEventSource, string>;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @InjectQueue(STRIPE_EVENTS_QUEUE) private readonly queue: Queue<StripeEventJob>,
    config: ConfigService<Env, true>,
  ) {
    this.secrets = {
      connect: config.get('STRIPE_CONNECT_WEBHOOK_SECRET', { infer: true }),
      billing: config.get('STRIPE_BILLING_WEBHOOK_SECRET', { infer: true }),
    };
    // Without a listener, BullMQ prints errors itself. add() below says what matters.
    this.queue.on('error', () => undefined);
  }

  /** Once this returns, the event is stored. If it throws, Stripe sends it again. */
  async receive(
    source: StripeEventSource,
    body: Buffer | undefined,
    signature: string | undefined,
  ): Promise<WebhookResponse> {
    const event = this.verify(source, body, signature);
    const isNew = await this.db.saveStripeEvent({ ...event, source }, new Date());
    if (isNew) await this.wakeWorker(event.id);
    return { received: true };
  }

  private verify(source: StripeEventSource, body: Buffer | undefined, signature?: string) {
    if (!body || !signature) throw this.refuse(source, 'it is not signed');
    try {
      // Also refuses what was signed more than five minutes ago.
      verifyHeader(body, signature, this.secrets[source]);
    } catch {
      throw this.refuse(source, 'the signature is wrong or old');
    }
    const content: unknown = JSON.parse(body.toString('utf8'));
    const event = stripeEventSchema.safeParse(content);
    if (event.success) return event.data;
    const isSnapshot = (content as { object?: unknown } | null)?.object === 'event';
    throw this.refuse(
      source,
      isSnapshot ? 'the payload format in Stripe must be "thin"' : 'the event has another form',
    );
  }

  private refuse(source: StripeEventSource, reason: string): DomainError {
    this.logger.warn(`Refused a webhook for ${source}: ${reason}`);
    return new DomainError('WEBHOOK_NOT_VALID', 'This webhook is not valid.');
  }

  /** Only makes it faster: the worker also looks for events every minute. */
  private async wakeWorker(eventId: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const tooLate = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Too late')), MAX_WAIT_MS);
    });
    try {
      // If Redis comes back later, the job is added then. That does no harm.
      await Promise.race([this.queue.add(PROCESS_STRIPE_EVENT, { eventId }), tooLate]);
    } catch {
      this.logger.error(`Redis does not answer, so the event ${eventId} waits for a minute`);
    } finally {
      clearTimeout(timer);
    }
  }
}
