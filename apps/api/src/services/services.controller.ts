import {
  idSchema,
  moveSchema,
  saveServiceSchema,
  serviceListResponseSchema,
  serviceResponseSchema,
  type MoveInput,
  type SaveServiceInput,
  type ServiceListResponse,
  type ServiceResponse,
} from '@bookly/shared';
import { Body, Controller, Get, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { ServicesService } from './services.service.js';

@Controller('businesses/:tenantId/services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @Endpoint({
    summary: 'List the services and their categories, including archived services',
    roles: ['owner', 'admin'],
    response: serviceListResponseSchema,
  })
  list(@Param('tenantId') tenantId: string): Promise<ServiceListResponse> {
    return this.services.list(tenantId);
  }

  @Post()
  @Endpoint({
    summary: 'Add a service, at the end of its category',
    roles: ['owner', 'admin'],
    status: HttpStatus.CREATED,
    response: serviceResponseSchema,
    hasInput: true,
    errors: [
      ...(['CATEGORY_NOT_FOUND', 'CURRENCY_CHANGED', 'STAFF_NOT_FOUND'] as const),
      ...(['PAYMENT_NOT_VALID', 'PAYMENTS_NOT_READY'] as const),
    ],
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: saveServiceSchema }) input: SaveServiceInput,
  ): Promise<ServiceResponse> {
    return this.services.create({ tenantId, userId: user.id }, input);
  }

  @Patch(':serviceId')
  @Endpoint({
    summary: 'Change a service. In a new category it goes to the end',
    roles: ['owner', 'admin'],
    response: serviceResponseSchema,
    hasInput: true,
    errors: [
      ...(['SERVICE_NOT_FOUND', 'CATEGORY_NOT_FOUND', 'CURRENCY_CHANGED'] as const),
      ...(['STAFF_NOT_FOUND', 'PAYMENT_NOT_VALID', 'PAYMENTS_NOT_READY'] as const),
    ],
  })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('serviceId', { schema: idSchema }) serviceId: string,
    @Body({ schema: saveServiceSchema }) input: SaveServiceInput,
  ): Promise<ServiceResponse> {
    return this.services.update({ tenantId, userId: user.id }, serviceId, input);
  }

  @Post(':serviceId/move')
  @Endpoint({
    summary: 'Move a service up or down within its category',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['SERVICE_NOT_FOUND'],
  })
  move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('serviceId', { schema: idSchema }) serviceId: string,
    @Body({ schema: moveSchema }) { direction }: MoveInput,
  ): Promise<void> {
    return this.services.move({ tenantId, userId: user.id }, serviceId, direction);
  }

  @Post(':serviceId/archive')
  @Endpoint({
    summary: 'Archive a service, so that it can no longer be booked',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['SERVICE_NOT_FOUND'],
  })
  archive(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('serviceId', { schema: idSchema }) serviceId: string,
  ): Promise<void> {
    return this.services.archive({ tenantId, userId: user.id }, serviceId);
  }

  @Post(':serviceId/restore')
  @Endpoint({
    summary: 'Restore an archived service, at the end of its category',
    roles: ['owner', 'admin'],
    hasInput: true,
    errors: ['SERVICE_NOT_FOUND'],
  })
  restore(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Param('serviceId', { schema: idSchema }) serviceId: string,
  ): Promise<void> {
    return this.services.restore({ tenantId, userId: user.id }, serviceId);
  }
}
