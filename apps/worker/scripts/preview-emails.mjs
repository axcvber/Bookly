// Sends every example email to Mailpit: pnpm emails:preview
import { writeEmail } from '@bookly/emails';
import { examples } from '@bookly/emails/examples';
import { createMailer } from '../dist/notifications/mailer.js';

const mailpitUrl = 'http://localhost:8025';
const mailer = createMailer({ from: 'hello@bookly.test', mailpitUrl });
for (const [name, example] of Object.entries(examples)) {
  const { outcome } = await mailer({
    ...{ id: name, to: 'preview@bookly.test', fromName: example.business.name },
    replyTo: example.business.contactEmail,
    ...(await writeEmail(example, new Date())),
  });
  console.log(`${outcome.padEnd(6)}${name}`);
  if (outcome !== 'sent') process.exitCode = 1;
}
console.log(`Open ${mailpitUrl}`);
