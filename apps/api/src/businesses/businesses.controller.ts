import type { Database } from '@bookly/db';
import { createBusiness } from '@bookly/domain';
import {
  businessResponseSchema,
  createBusinessSchema,
  type BusinessResponse,
  type CreateBusinessInput,
} from '@bookly/shared';
import { Body, Controller, HttpStatus, Inject, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.module.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';

@Controller('businesses')
export class BusinessesController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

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
    return createBusiness(this.db, user.id, input);
  }
}
