import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { APPOINTMENTS_QUEUE, AppointmentsProcessor } from './appointments.processor.js';
import { AppointmentsService } from './appointments.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: APPOINTMENTS_QUEUE })],
  providers: [AppointmentsService, AppointmentsProcessor],
})
export class AppointmentsModule {}
