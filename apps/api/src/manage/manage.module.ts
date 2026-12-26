import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { ManageController } from './manage.controller.js';
import { ManageService } from './manage.service.js';

@Module({
  imports: [FilesModule],
  controllers: [ManageController],
  providers: [ManageService],
})
export class ManageModule {}
