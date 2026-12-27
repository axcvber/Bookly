import {
  setPublishedSchema,
  setupResponseSchema,
  type SetPublishedInput,
  type SetupResponse,
} from '@bookly/shared';
import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { PublishingService } from './publishing.service.js';

@Controller('businesses/:tenantId')
export class PublishingController {
  constructor(private readonly publishing: PublishingService) {}

  @Get('setup')
  @Endpoint({
    summary: 'What is done and what is missing until customers can book online',
    roles: ['owner', 'admin'],
    response: setupResponseSchema,
  })
  getSetup(@Param('tenantId') tenantId: string): Promise<SetupResponse> {
    return this.publishing.getSetup(tenantId);
  }

  @Put('published')
  @Endpoint({
    summary: 'Switch online booking on or off. Existing appointments stay as they are',
    roles: ['owner', 'admin'],
    response: setupResponseSchema,
    hasInput: true,
    errors: ['SETUP_INCOMPLETE'],
  })
  setPublished(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tenantId') tenantId: string,
    @Body({ schema: setPublishedSchema }) { isPublished }: SetPublishedInput,
  ): Promise<SetupResponse> {
    return this.publishing.setPublished({ tenantId, userId: user.id }, isPublished);
  }
}
