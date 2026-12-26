import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { BookingController } from './booking.controller.js';
import { BookingService } from './booking.service.js';

@Module({
  imports: [FilesModule],
  controllers: [BookingController],
  providers: [BookingService],
})
export class BookingModule {}
