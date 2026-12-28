import { describe, expect, it } from 'vitest';
import { examples } from './examples.js';
import { writeEmail, type AppointmentEmail, type EmailContent } from './index.js';

const now = new Date('2027-01-01T08:00:00Z');
const write = (email: EmailContent) => writeEmail(email, now);
const example = (name: string) => {
  const found = examples[name];
  if (!found) throw new Error(`There is no example ${name}`);
  return found;
};
/** The confirmation with other values. */
const confirmation = (
  appointment: Partial<AppointmentEmail>,
  business: Partial<EmailContent['business']> = {},
): EmailContent => {
  const base = example('confirmation');
  return {
    business: { ...base.business, ...business },
    content: { ...(base.content as AppointmentEmail), ...appointment },
  };
};
const fileOf = async (email: EmailContent) => (await write(email)).attachments[0]?.content ?? '';

describe.each(Object.entries(examples))('%s', (_, email) => {
  it('has a subject, a link and the same in both versions', async () => {
    const { subject, html, text } = await write(email);
    expect(subject).toMatch(/^\S.*\S$/);
    expect(html).toMatch(/^<!DOCTYPE/i);
    expect(`${html}${text}`).not.toMatch(/undefined|null|NaN|\[object/);
    const { link } = email.content;
    if (link) {
      expect(html).toContain(`href="${link}"`);
      expect(text).toContain(link);
    }
  });
});

it('has the times of the business, in winter and in summer', async () => {
  expect((await write(confirmation({}))).text).toMatch(/Tuesday 5 January 2027\s+10:15–11:00/);
  const summer = confirmation({
    startsAt: new Date('2027-07-06T09:15:00Z'),
    endsAt: new Date('2027-07-06T10:00:00Z'),
  });
  expect((await write(summer)).text).toMatch(/Tuesday 6 July 2027\s+11:15–12:00/);
});

it('looks like the business for customers, and like Bookly for the team', async () => {
  const look = { accentColor: '#ffd400', logoUrl: 'https://files.example/logo.png' };
  const forCustomer = (await write(confirmation({}, look))).html;
  expect(forCustomer).toContain('#ffd400');
  // Dark text, because white is not readable on yellow.
  expect(forCustomer).toMatch(/color:\s*#1b1c1c[^"]*"[^>]*>Manage appointment/);
  expect(forCustomer).toContain('src="https://files.example/logo.png"');
  const forTeam = (await write(confirmation({ isForCustomer: false }, look))).html;
  expect(forTeam).not.toMatch(/#ffd400|logo\.png/);
});

it('says where answers go', async () => {
  expect((await write(confirmation({}))).text).toContain('Your answer goes to Atelier Nord.');
  const without = await write(confirmation({}, { contactEmail: null }));
  expect(without.text).toContain('Nobody reads answers to this email.');
});

describe('names that try something', () => {
  const evil = 'A"><script>alert(1)</script>\r\nBcc: x@evil.test\nEND:VEVENT;,\\';
  const email = confirmation({ service: evil, staff: evil }, { name: evil, address: evil });

  it('stay text in the HTML and one line in the subject', async () => {
    const { html, subject } = await write(email);
    expect(html).not.toContain('<script');
    expect(html).toContain('&lt;script&gt;');
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it('cannot add lines to the calendar file', async () => {
    const lines = (await fileOf(email)).split('\r\n');
    expect(lines.filter((line) => line.startsWith('END:VEVENT'))).toHaveLength(1);
    expect(lines.some((line) => /^(Bcc|\n)/.test(line))).toBe(false);
  });
});

describe('the calendar file', () => {
  it('has the time in UTC and an ID that stays, with a rising version', async () => {
    const first = await fileOf(confirmation({}));
    expect(first).toContain('DTSTART:20270105T091500Z\r\nDTEND:20270105T100000Z\r\n');
    expect(first).toContain('SEQUENCE:0\r\n');
    const id = /UID:.*/.exec(first)?.[0];
    const moved = await fileOf(example('new time'));
    expect(moved).toContain(`${id}\r\nSEQUENCE:1\r\n`.replaceAll('\r\r', '\r'));
    const cancelled = await fileOf(example('cancelled'));
    expect(cancelled).toContain('SEQUENCE:2\r\n');
    expect(cancelled).toContain('STATUS:CANCELLED\r\n');
  });

  it('folds long lines without breaking a character', async () => {
    const address = 'Østergade 1, København Ø 🏠 '.repeat(8).trim();
    const file = await fileOf(confirmation({}, { address }));
    for (const line of file.split('\r\n')) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    }
    const unfolded = file.replaceAll('\r\n ', '');
    expect(unfolded).toContain(`LOCATION:${address.replaceAll(',', '\\,')}`);
  });

  it('has no link, because people share their calendars', async () => {
    expect(await fileOf(confirmation({}))).not.toContain('token');
  });

  it.each(['reminder', 'team: new booking', 'invitation', 'time off approved'])(
    'is not in: %s',
    async (name) => {
      expect((await write(example(name))).attachments).toEqual([]);
    },
  );
});
