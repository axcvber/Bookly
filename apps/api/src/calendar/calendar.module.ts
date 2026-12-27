import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { CalendarController } from './calendar.controller.js';
import { CalendarService } from './calendar.service.js';

@Module({
  imports: [FilesModule],
  controllers: [CalendarController],
  providers: [CalendarService],
})
export class CalendarModule {}
