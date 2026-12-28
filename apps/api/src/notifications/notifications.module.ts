import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { RemindersController } from './reminders.controller.js';

@Module({
  controllers: [RemindersController, NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
