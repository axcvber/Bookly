import {
  customerExportSchema,
  customerListResponseSchema,
  customerListSchema,
  customerNotesSchema,
  customerResponseSchema,
  idSchema,
  updateCustomerSchema,
  type CustomerExport,
  type CustomerListInput,
  type CustomerListResponse,
  type CustomerNotesInput,
  type CustomerResponse,
  type UpdateCustomerInput,
} from '@bookly/shared';
import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { CustomersService } from './customers.service.js';

@Controller('businesses/:tenantId/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  // Not GET, for the same reason as the search.
  @Post('list')
  @Endpoint({
    summary: 'List customers by name, 50 at a time, or find some of them',
    roles: ['owner', 'admin'],
    response: customerListResponseSchema,
    hasInput: true,
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: customerListSchema }) input: CustomerListInput,
  ): Promise<CustomerListResponse> {
    return this.customers.list({ tenantId, userId: user.id }, input);
  }

  @Get(':customerId')
  @Endpoint({
    summary: 'Get a customer with notes and history',
    roles: ['owner', 'admin'],
    response: customerResponseSchema,
    hasInput: true,
    errors: ['CUSTOMER_NOT_FOUND'],
  })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('customerId', { schema: idSchema }) id: string,
  ): Promise<CustomerResponse> {
    return this.customers.get({ tenantId, userId: user.id }, id);
  }

  @Patch(':customerId')
  @Endpoint({
    summary: 'Change the contact details of a customer',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['CUSTOMER_NOT_FOUND', 'CUSTOMER_EMAIL_TAKEN'],
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('customerId', { schema: idSchema }) id: string,
    @Body({ schema: updateCustomerSchema }) input: UpdateCustomerInput,
  ): Promise<void> {
    return this.customers.update({ tenantId, userId: user.id }, id, input);
  }

  @Put(':customerId/notes')
  @Endpoint({
    summary: 'Change the notes about a customer',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['CUSTOMER_NOT_FOUND'],
  })
  setNotes(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('customerId', { schema: idSchema }) id: string,
    @Body({ schema: customerNotesSchema }) input: CustomerNotesInput,
  ): Promise<void> {
    return this.customers.setNotes({ tenantId, userId: user.id }, id, input);
  }

  @Get(':customerId/export')
  @Endpoint({
    summary: 'Get everything that is saved about a customer',
    roles: ['owner', 'admin'],
    response: customerExportSchema,
    hasInput: true,
    errors: ['CUSTOMER_NOT_FOUND'],
  })
  export(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('customerId', { schema: idSchema }) id: string,
  ): Promise<CustomerExport> {
    return this.customers.export({ tenantId, userId: user.id }, id);
  }

  @Post(':customerId/erase')
  @Endpoint({
    summary: 'Forget who a customer was, for good. Their appointments stay without a name.',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['CUSTOMER_NOT_FOUND', 'CUSTOMER_HAS_APPOINTMENTS', 'CUSTOMER_EMAIL_PENDING'],
  })
  erase(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('customerId', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.customers.erase({ tenantId, userId: user.id }, id);
  }
}
