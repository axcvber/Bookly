import { meResponseSchema, type MeResponse } from '@bookly/shared';
import { Controller, Get } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { BusinessesService } from '../businesses/businesses.service.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';

@Controller('me')
export class MeController {
  constructor(private readonly businesses: BusinessesService) {}

  @Get()
  @Endpoint({
    summary: 'Get the signed-in user and their businesses',
    response: meResponseSchema,
  })
  async get(@CurrentUser() user: AuthenticatedUser): Promise<MeResponse> {
    return { ...user, businesses: await this.businesses.listFor(user) };
  }
}
