import { Module } from '@nestjs/common';
import { BusinessesModule } from '../businesses/businesses.module.js';
import { MeController } from './me.controller.js';

@Module({
  imports: [BusinessesModule],
  controllers: [MeController],
})
export class MeModule {}
