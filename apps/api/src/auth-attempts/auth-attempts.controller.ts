import { authAttemptSchema, type AuthAttemptInput } from '@bookly/shared';
import { Body, Controller, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { VisitorService } from '../limits/visitor.service.js';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { AuthAttemptsService } from './auth-attempts.service.js';

/** The web app signs people in with Supabase, and asks here first whether it may. */
@Controller('public/auth-attempts')
export class AuthAttemptsController {
  constructor(
    private readonly attempts: AuthAttemptsService,
    private readonly visitors: VisitorService,
  ) {}

  @Post()
  @Endpoint({
    summary: 'Count an attempt to sign in or to send an email, and refuse too many',
    isPublic: true,
    limit: 'by-kind',
    hasInput: true,
  })
  count(
    @Body({ schema: authAttemptSchema }) input: AuthAttemptInput,
    @Req() request: Request,
  ): Promise<void> {
    return this.attempts.count(input, this.visitors.find(request));
  }
}
