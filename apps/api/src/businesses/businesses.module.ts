import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { BusinessesController } from './businesses.controller.js';
import { BusinessesService } from './businesses.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [FilesModule],
  controllers: [BusinessesController, ProfileController],
  providers: [BusinessesService, ProfileService],
  exports: [BusinessesService],
})
export class BusinessesModule {}
