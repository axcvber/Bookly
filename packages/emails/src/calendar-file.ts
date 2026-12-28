import type { Attachment, AppointmentEmail, Business } from './types.js';

/** Without what would end a line: that could add other entries to the file. */
const escape = (text: string) =>
  text
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/\p{Cc}/gu, '')
    .trim()
    .replaceAll(/[\\;,]/g, (sign) => `\\${sign}`);

/** Such as 20261228T101500Z */
const moment = (date: Date) => date.toISOString().replaceAll(/[-:]|\.\d+/g, '');

/** At most 75 bytes in a line, without cutting a character in two. */
function fold(line: string): string {
  const lines: string[] = [];
  let current = '';
  for (const character of line) {
    if (Buffer.byteLength(current + character) > 75) {
      lines.push(current);
      // The space says that the line goes on.
      current = ' ';
    }
    current += character;
  }
  return [...lines, current].join('\r\n');
}

/**
 * The appointment for a calendar program, by RFC 5545. The same ID and a higher version
 * replace the entry of an earlier email. It has no link: people share their calendars,
 * and whoever has the link can cancel the appointment.
 */
export function calendarFile(
  { appointmentId, version, startsAt, endsAt, service, staff, type }: AppointmentEmail,
  { name, address, phone }: Business,
  now: Date,
): Attachment {
  const isCancelled = type === 'cancelled';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Bookly//Bookly//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appointmentId}@bookly`,
    `SEQUENCE:${version}`,
    `DTSTAMP:${moment(now)}`,
    `DTSTART:${moment(startsAt)}`,
    `DTEND:${moment(endsAt)}`,
    `SUMMARY:${escape(`${service}, ${name}`)}`,
    ...(address ? [`LOCATION:${escape(address)}`] : []),
    `DESCRIPTION:${escape(`With ${staff}.${phone ? ` Phone: ${phone}` : ''}`)}`,
    `STATUS:${isCancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return {
    filename: isCancelled ? 'cancelled.ics' : 'appointment.ics',
    contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
    content: `${lines.map(fold).join('\r\n')}\r\n`,
  };
}
