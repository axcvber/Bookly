import { healthResponseSchema, type HealthResponse } from '@bookly/shared';
import { Controller, Get } from '@nestjs/common';
import { Endpoint } from '../openapi/endpoint.decorator.js';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Endpoint({
    summary: 'Tell whether the API is up',
    response: healthResponseSchema,
    isPublic: true,
    limit: 'none',
  })
  check(): HealthResponse {
    return this.healthService.check();
  }
}
