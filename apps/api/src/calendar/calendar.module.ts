import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { CalendarController } from './calendar.controller.js';
import { CalendarService } from './calendar.service.js';
import { LivePassService } from './live-pass.service.js';

@Module({
  imports: [FilesModule],
  controllers: [CalendarController],
  providers: [CalendarService, LivePassService],
})
export class CalendarModule {}
