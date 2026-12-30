import { webhookResponseSchema, type WebhookResponse } from '@bookly/shared';
import { Controller, Headers, Post, Req, type RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { StripeService } from './stripe.service.js';

const SIGNATURE = 'stripe-signature';
const common = {
  response: webhookResponseSchema,
  isPublic: true,
  // All events come from a few addresses of Stripe, and one without its signature costs
  // almost nothing.
  limit: 'none',
  errors: ['WEBHOOK_NOT_VALID'],
} satisfies Partial<Parameters<typeof Endpoint>[0]>;

/** Reachable from the internet, see infra/dokploy/Caddyfile. */
@Controller('webhooks/stripe')
export class StripeController {
  constructor(private readonly stripe: StripeService) {}

  @Post('connect')
  @Endpoint({ ...common, summary: 'Events of Stripe about payments from customers to businesses' })
  connect(
    @Req() { rawBody }: RawBodyRequest<Request>,
    @Headers(SIGNATURE) signature?: string,
  ): Promise<WebhookResponse> {
    return this.stripe.receive('connect', rawBody, signature);
  }

  @Post('billing')
  @Endpoint({ ...common, summary: 'Events of Stripe about payments from businesses to Bookly' })
  billing(
    @Req() { rawBody }: RawBodyRequest<Request>,
    @Headers(SIGNATURE) signature?: string,
  ): Promise<WebhookResponse> {
    return this.stripe.receive('billing', rawBody, signature);
  }
}
