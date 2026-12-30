import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { DatabaseModule } from './database/database.module.js';
import { validateEnv } from './env.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { QueuesModule } from './queues/queues.module.js';
import { RedisModule } from './redis/redis.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '../../.env', validate: validateEnv }),
    DatabaseModule,
    RedisModule,
    QueuesModule,
    AppointmentsModule,
    NotificationsModule,
  ],
})
export class AppModule {}
