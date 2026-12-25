import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { StaffController } from './staff.controller.js';
import { StaffService } from './staff.service.js';

@Module({
  imports: [FilesModule],
  controllers: [StaffController],
  providers: [StaffService],
})
export class StaffModule {}
