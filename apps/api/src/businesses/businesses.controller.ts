import {
  businessResponseSchema,
  createBusinessSchema,
  type BusinessResponse,
  type CreateBusinessInput,
} from '@bookly/shared';
import { Body, Controller, HttpStatus, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { BusinessesService } from './businesses.service.js';

@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businesses: BusinessesService) {}

  @Post()
  @Endpoint({
    summary: 'Create a business and become its owner',
    status: HttpStatus.CREATED,
    response: businessResponseSchema,
    hasInput: true,
  })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createBusinessSchema }) input: CreateBusinessInput,
  ): Promise<BusinessResponse> {
    return this.businesses.create(user, input);
  }
}
