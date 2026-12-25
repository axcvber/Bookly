import { Module } from '@nestjs/common';
import { HolidaysController } from './holidays.controller.js';
import { SchedulesController } from './schedules.controller.js';
import { SchedulesService } from './schedules.service.js';
import { TimeOffRequestsController } from './time-off-requests.controller.js';

@Module({
  controllers: [SchedulesController, TimeOffRequestsController, HolidaysController],
  providers: [SchedulesService],
})
export class SchedulesModule {}
