import type { AuthAttemptInput } from '@bookly/shared';
import { Injectable } from '@nestjs/common';
import { authLimits, type Counter } from '../limits/limits.js';
import { LimitsService } from '../limits/limits.service.js';

@Injectable()
export class AuthAttemptsService {
  constructor(private readonly limits: LimitsService) {}

  /** Throws when it is one too many. Never says whether the email has an account. */
  async count(input: AuthAttemptInput, visitor: string | null): Promise<void> {
    const { email } = input;
    if (input.kind === 'sign-in') {
      const { visitorAndEmail, visitor: all } = authLimits.signIn;
      if (!visitor) return;
      await this.limits.count([
        { ...visitorAndEmail, name: 'sign-in-email', who: `${visitor} ${email}` },
        { ...all, name: 'sign-in', who: visitor },
      ]);
      return;
    }
    const counters: Counter[] = [{ ...authLimits.email.email, name: 'email', who: email }];
    if (visitor)
      counters.push({ ...authLimits.email.visitor, name: 'email-visitor', who: visitor });
    await this.limits.count(counters);
  }
}
