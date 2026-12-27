import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { CustomerSearchController } from './customer-search.controller.js';

@Module({
  controllers: [AppointmentsController, CustomerSearchController],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}
