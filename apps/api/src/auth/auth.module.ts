import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MembersModule } from '../members/members.module.js';
import { AuthGuard } from './auth.guard.js';
import { TenantGuard } from './tenant.guard.js';
import { TokenVerifierService } from './token-verifier.service.js';

@Module({
  imports: [MembersModule],
  providers: [
    TokenVerifierService,
    // In this order: the second one needs the user that the first one finds.
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: TenantGuard },
  ],
})
export class AuthModule {}
