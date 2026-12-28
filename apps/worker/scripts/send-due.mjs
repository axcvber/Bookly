// Sends every email that is due once, for the browser tests: they have no worker that
// runs all the time, and waiting for its next minute would take too long.
import { createDatabase } from '@bookly/db';
import { ConfigService } from '@nestjs/config';
import { createMailer } from '../dist/notifications/mailer.js';
import { NotificationsService } from '../dist/notifications/notifications.service.js';

const { DATABASE_URL, EMAIL_FROM, MAILPIT_URL } = process.env;
const db = createDatabase({ url: DATABASE_URL, maxConnections: 2 });
// Never Resend: these are tests.
const mailer = createMailer({ from: EMAIL_FROM, mailpitUrl: MAILPIT_URL });
const config = new ConfigService(process.env);
await new NotificationsService(db, mailer, config).sendDue(() => new Date());
await db.disconnect();
