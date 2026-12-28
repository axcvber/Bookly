import { render } from '@react-email/render';
import { calendarFile } from './calendar-file.js';
import { oneLine } from './format.js';
import { appointmentEmail, invitationEmail, timeOffEmail } from './templates.js';
import type { EmailContent, WrittenEmail } from './types.js';

export type * from './types.js';

function choose({ business, content }: EmailContent) {
  switch (content.kind) {
    case 'appointment':
      return appointmentEmail(content, business);
    case 'invitation':
      return invitationEmail(content, business);
    case 'time_off':
      return timeOffEmail(content, business);
  }
}

/** Both versions of the text, and what is attached. */
export async function writeEmail(email: EmailContent, now: Date): Promise<WrittenEmail> {
  const { subject, element } = choose(email);
  const { business, content } = email;
  const hasFile =
    content.kind === 'appointment' && content.isForCustomer && content.type !== 'reminder';
  return {
    subject: oneLine(subject),
    html: await render(element),
    text: await render(element, {
      plainText: true,
      htmlToTextOptions: {
        selectors: [
          { selector: 'img', format: 'skip' },
          { selector: 'h1', options: { uppercase: false } },
        ],
      },
    }),
    attachments: hasFile ? [calendarFile(content, business, now)] : [],
  };
}
