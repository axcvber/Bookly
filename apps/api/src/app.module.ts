import {
  Module,
  StandardSchemaSerializerInterceptor,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { AppointmentsModule } from './appointments/appointments.module.js';
import { AuthAttemptsModule } from './auth-attempts/auth-attempts.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BookingModule } from './booking/booking.module.js';
import { BusinessesModule } from './businesses/businesses.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { DatabaseModule } from './database/database.module.js';
import { validateEnv } from './env.js';
import { ErrorsFilter, InvalidInputError } from './errors/errors.filter.js';
import { HealthModule } from './health/health.module.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { LimitsModule } from './limits/limits.module.js';
import { ManageModule } from './manage/manage.module.js';
import { MeModule } from './me/me.module.js';
import { MembersModule } from './members/members.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { SchedulesModule } from './schedules/schedules.module.js';
import { ServicesModule } from './services/services.module.js';
import { StaffModule } from './staff/staff.module.js';
import { StripeModule } from './stripe/stripe.module.js';

const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) =>
    new InvalidInputError(
      issues.map(({ path = [], message }) => {
        const field = path.map((part) => String(typeof part === 'object' ? part.key : part));
        return field.length > 0 ? `${field.join('.')}: ${message}` : message;
      }),
    ),
});

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '../../.env', validate: validateEnv }),
    DatabaseModule,
    LimitsModule,
    AuthModule,
    AuthAttemptsModule,
    HealthModule,
    MeModule,
    BusinessesModule,
    InvitationsModule,
    MembersModule,
    ServicesModule,
    StaffModule,
    SchedulesModule,
    CalendarModule,
    AppointmentsModule,
    CustomersModule,
    NotificationsModule,
    BookingModule,
    ManageModule,
    PaymentsModule,
    StripeModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: ErrorsFilter },
    { provide: APP_PIPE, useValue: validationPipe },
    { provide: APP_INTERCEPTOR, useClass: StandardSchemaSerializerInterceptor },
  ],
})
export class AppModule {}
