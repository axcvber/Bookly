import { policiesSchema, type Policies } from '@bookly/shared';
import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { PoliciesService } from './policies.service.js';

@Controller('businesses/:tenantId/policies')
export class PoliciesController {
  constructor(private readonly policies: PoliciesService) {}

  @Get()
  @Endpoint({
    summary: 'Get the booking policies',
    roles: ['owner', 'admin'],
    response: policiesSchema,
  })
  get(@Param('tenantId') tenantId: string): Promise<Policies> {
    return this.policies.get(tenantId);
  }

  @Put()
  @Endpoint({
    summary: 'Change the booking policies. Existing appointments keep theirs',
    roles: ['owner', 'admin'],
    response: policiesSchema,
    hasInput: true,
  })
  set(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: policiesSchema }) input: Policies,
  ): Promise<Policies> {
    return this.policies.set({ tenantId, userId: user.id }, input);
  }
}
