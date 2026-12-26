import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { BusinessesController } from './businesses.controller.js';
import { BusinessesService } from './businesses.service.js';
import { PoliciesController } from './policies.controller.js';
import { PoliciesService } from './policies.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [FilesModule],
  controllers: [BusinessesController, ProfileController, PoliciesController],
  providers: [BusinessesService, ProfileService, PoliciesService],
  exports: [BusinessesService],
})
export class BusinessesModule {}
