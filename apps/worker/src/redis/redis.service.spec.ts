import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RedisService } from './redis.service.js';

describe('RedisService', () => {
  it('stops startup when Redis is unreachable, without logging the password', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // Nothing listens on port 1.
    const config = new ConfigService({ REDIS_URL: 'redis://:s3cret@127.0.0.1:1' });
    const module = await Test.createTestingModule({
      providers: [RedisService, { provide: ConfigService, useValue: config }],
    }).compile();

    await expect(module.init()).rejects.toThrow();
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('s3cret');
  });

  it('connects to a real Redis', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    // CI and local development use the same service: pnpm services:up.
    const config = new ConfigService({ REDIS_URL: 'redis://localhost:6379' });
    const module = await Test.createTestingModule({
      providers: [RedisService, { provide: ConfigService, useValue: config }],
    }).compile();
    await module.init();
    expect(log).toHaveBeenCalledWith('Connected to Redis');
    await module.close();
  });
});
