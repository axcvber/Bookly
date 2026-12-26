import { createHmac } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../env.js';
import { RateLimitedError } from './errors.js';
import type { Counter } from './limits.js';

/**
 * Counts in all keys and returns how long to wait, in milliseconds, or 0. In one step,
 * so that no counter can stay without an end.
 */
const COUNT = `
local wait = 0
for i, key in ipairs(KEYS) do
  local count = redis.call('INCR', key)
  if count == 1 then redis.call('PEXPIRE', key, ARGV[2 * i]) end
  if count > tonumber(ARGV[2 * i - 1]) then
    wait = math.max(wait, redis.call('PTTL', key), 1)
  end
end
return wait`;

const LOG_INTERVAL = 60_000;

@Injectable()
export class LimitsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LimitsService.name);
  private readonly redis: Redis;
  private readonly hashKey: Buffer;
  private lastProblem = 0;

  constructor(config: ConfigService<Env, true>) {
    this.redis = new Redis(config.get('REDIS_URL', { infer: true }), {
      lazyConnect: true,
      connectTimeout: 2000,
      // People should not wait for a check that does not answer.
      commandTimeout: 500,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
    });
    // Without a listener, ioredis prints errors itself.
    this.redis.on('error', () => this.reportProblem());
    // Another key than for the links, made from the same secret.
    const secret = config.get('BOOKING_LINK_SECRET', { infer: true });
    this.hashKey = createHmac('sha256', secret).update('limits').digest();
  }

  /** Without Redis the API still starts. It connects as soon as Redis is there. */
  async onModuleInit(): Promise<void> {
    await this.redis.connect().catch(() => undefined);
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  /**
   * Counts one attempt, and throws when it is one too many. When Redis is down
   * everything passes: an outage must not stop a business from taking bookings.
   */
  async count(counters: Counter[]): Promise<void> {
    if (counters.length === 0) return;
    const keys = counters.map(
      ({ name, who, seconds }) => `limit:${name}:${seconds}:${this.hash(who)}`,
    );
    const limits = counters.flatMap(({ max, seconds }) => [max, seconds * 1000]);
    let wait: number;
    try {
      wait = Number(await this.redis.eval(COUNT, keys.length, ...keys, ...limits));
    } catch {
      this.reportProblem();
      return;
    }
    if (wait > 0) throw new RateLimitedError(Math.ceil(wait / 1000));
  }

  private hash(who: string): string {
    return createHmac('sha256', this.hashKey).update(who).digest('base64url').slice(0, 22);
  }

  /** Not for every request. Without the message, which can contain the address. */
  private reportProblem(): void {
    if (Date.now() - this.lastProblem < LOG_INTERVAL) return;
    this.lastProblem = Date.now();
    this.logger.error('Redis does not answer, so nothing is limited');
  }
}
