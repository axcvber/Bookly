import {
  customerSearchResponseSchema,
  customerSearchSchema,
  type CustomerSearchInput,
  type CustomerSearchResponse,
} from '@bookly/shared';
import { Body, Controller, Param, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { AppointmentsService } from './appointments.service.js';

@Controller('businesses/:tenantId/customers')
export class CustomerSearchController {
  constructor(private readonly appointments: AppointmentsService) {}

  // Not GET: names and phone numbers would be in addresses, which proxies log.
  @Post('search')
  @Endpoint({
    summary: 'Find saved customers by name, phone or email. Staff only find their own.',
    roles: ['owner', 'admin', 'staff'],
    response: customerSearchResponseSchema,
    hasInput: true,
  })
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: customerSearchSchema }) { query }: CustomerSearchInput,
  ): Promise<CustomerSearchResponse> {
    return this.appointments.search({ tenantId, userId: user.id }, query);
  }
}
