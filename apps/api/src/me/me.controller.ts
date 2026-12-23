import type { Database } from '@bookly/db';
import { listBusinesses } from '@bookly/domain';
import { meResponseSchema, type MeResponse } from '@bookly/shared';
import { Controller, Get, Inject } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/current-user.js';
import { DATABASE } from '../database/database.module.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';

@Controller('me')
export class MeController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @Endpoint({
    summary: 'Get the signed-in user and their businesses',
    response: meResponseSchema,
  })
  async get(@CurrentUser() user: AuthenticatedUser): Promise<MeResponse> {
    return { ...user, businesses: await listBusinesses(this.db, user.id) };
  }
}
