import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { BusinessesController } from './businesses.controller.js';
import { BusinessesService } from './businesses.service.js';
import { PoliciesController } from './policies.controller.js';
import { PoliciesService } from './policies.service.js';
import { PublishingController } from './publishing.controller.js';
import { PublishingService } from './publishing.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

@Module({
  imports: [FilesModule],
  controllers: [BusinessesController, ProfileController, PoliciesController, PublishingController],
  providers: [BusinessesService, ProfileService, PoliciesService, PublishingService],
  exports: [BusinessesService],
})
export class BusinessesModule {}
