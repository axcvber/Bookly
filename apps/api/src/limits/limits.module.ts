import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { LimitsGuard } from './limits.guard.js';
import { LimitsService } from './limits.service.js';
import { VisitorService } from './visitor.service.js';

@Module({
  providers: [LimitsService, VisitorService, { provide: APP_GUARD, useClass: LimitsGuard }],
  exports: [LimitsService, VisitorService],
})
export class LimitsModule {}
