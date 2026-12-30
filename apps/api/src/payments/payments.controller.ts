import {
  onboardingLinkResponseSchema,
  paymentAccountResponseSchema,
  type OnboardingLinkResponse,
  type PaymentAccountResponse,
} from '@bookly/shared';
import { Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { PaymentsService } from './payments.service.js';

@Controller('businesses/:tenantId/payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get()
  @Endpoint({
    summary: 'Whether customers can pay this business online, as Stripe last said it',
    roles: ['owner'],
    response: paymentAccountResponseSchema,
  })
  get(@Param('tenantId') tenantId: string): Promise<PaymentAccountResponse> {
    return this.payments.get(tenantId);
  }

  @Post('onboarding')
  @Endpoint({
    summary: "Get a link to Stripe's form. The first time, this makes the account",
    roles: ['owner'],
    limit: 'by-kind',
    response: onboardingLinkResponseSchema,
    errors: ['COUNTRY_MISSING', 'PAYMENTS_SET_UP', 'STRIPE_REFUSED', 'STRIPE_NOT_AVAILABLE'],
  })
  startOnboarding(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<OnboardingLinkResponse> {
    return this.payments.startOnboarding({ tenantId, userId: user.id }, user.email);
  }

  @Post('check')
  @Endpoint({
    summary: 'Ask Stripe for the current state, for example after its form',
    roles: ['owner'],
    response: paymentAccountResponseSchema,
    errors: ['STRIPE_NOT_AVAILABLE'],
  })
  check(@Param('tenantId') tenantId: string): Promise<PaymentAccountResponse> {
    return this.payments.check(tenantId);
  }

  @Delete()
  @Endpoint({
    summary: 'Disconnect the Stripe account, to connect another one. At Stripe it stays',
    roles: ['owner'],
    response: paymentAccountResponseSchema,
  })
  disconnect(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
  ): Promise<PaymentAccountResponse> {
    return this.payments.disconnect({ tenantId, userId: user.id });
  }
}
