import { Module } from '@nestjs/common';
import { LimitsModule } from '../limits/limits.module.js';
import { AuthAttemptsController } from './auth-attempts.controller.js';
import { AuthAttemptsService } from './auth-attempts.service.js';

@Module({
  imports: [LimitsModule],
  controllers: [AuthAttemptsController],
  providers: [AuthAttemptsService],
})
export class AuthAttemptsModule {}
