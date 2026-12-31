import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { AppointmentPaymentsService } from './appointment-payments.service.js';
import { BookingController } from './booking.controller.js';
import { PreviewController } from './preview.controller.js';
import { BookingService } from './booking.service.js';

@Module({
  imports: [FilesModule, PaymentsModule],
  controllers: [BookingController, PreviewController],
  providers: [BookingService, AppointmentPaymentsService],
})
export class BookingModule {}
