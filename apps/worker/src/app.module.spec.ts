import { Test } from '@nestjs/testing';
import { AppModule } from './app.module.js';

describe('AppModule', () => {
  it('starts and stops', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();

    await expect(module.init()).resolves.toBeDefined();
    await module.close();
  });
});
