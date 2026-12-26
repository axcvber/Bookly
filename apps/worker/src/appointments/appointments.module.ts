import { Module } from '@nestjs/common';
import { AppointmentsQueue } from './appointments.queue.js';
import { AppointmentsService } from './appointments.service.js';

@Module({ providers: [AppointmentsService, AppointmentsQueue] })
export class AppointmentsModule {}
