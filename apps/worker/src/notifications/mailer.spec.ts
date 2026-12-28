import { createMailer, type Email } from './mailer.js';

const email: Email = {
  ...{ id: 'the-id', to: 'freja@bookly.test', fromName: 'Atelier Nord' },
  ...{ replyTo: 'hello@nord.test', subject: 'Subject', text: 'Text' },
  html: '<p>Text</p>',
  attachments: [{ filename: 'a.ics', contentType: 'text/calendar', content: 'København' }],
};
const from = 'hello@bookly.test';

/** Resend, answering with this. */
function resend(status: number, body: object | string = {}) {
  const request = vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    ),
  );
  const mailer = createMailer({ from, resendKey: 're_key', request });
  const sent = () => {
    const [url, init] = request.mock.calls[0] ?? [];
    return { url, headers: init?.headers, body: JSON.parse(String(init?.body)) as object };
  };
  return { mailer, sent };
}

it('sends through Resend, with the ID as the idempotency key', async () => {
  const { mailer, sent } = resend(200, { id: 'x' });
  expect(await mailer(email)).toEqual({ outcome: 'sent' });
  expect(sent()).toEqual({
    url: 'https://api.resend.com/emails',
    headers: {
      ...{ 'content-type': 'application/json', authorization: 'Bearer re_key' },
      'idempotency-key': 'the-id',
    },
    body: {
      ...{ from: '"Atelier Nord via Bookly" <hello@bookly.test>', to: ['freja@bookly.test'] },
      ...{ reply_to: 'hello@nord.test', subject: 'Subject', text: 'Text' },
      html: '<p>Text</p>',
      attachments: [
        { filename: 'a.ics', content_type: 'text/calendar', content: 'S8O4YmVuaGF2bg==' },
      ],
    },
  });
});

it('does not let the name of a business change the sender', async () => {
  const { mailer, sent } = resend(200);
  await mailer({ ...email, fromName: 'Bank" <bank@evil.test>\r\nBcc: x' });
  expect(sent().body).toMatchObject({
    from: '"Bank bank@evil.test Bcc: x via Bookly" <hello@bookly.test>',
  });
});

it.each([
  [422, { name: 'validation_error', message: 'freja@…' }, 'refused', 'validation_error'],
  [429, { name: 'rate_limit_exceeded' }, 'retry', 'rate_limit_exceeded'],
  [429, { name: 'daily_quota_exceeded' }, 'quota', 'daily_quota_exceeded'],
  [429, { name: 'monthly_quota_exceeded' }, 'quota', 'monthly_quota_exceeded'],
  [409, { name: 'concurrent_idempotent_requests' }, 'retry', 'concurrent_idempotent_requests'],
  // Our key or domain is wrong. The address is fine, so this can work later.
  [403, { name: 'invalid_api_key' }, 'retry', 'invalid_api_key'],
  [500, { name: 'Not a code: freja@bookly.test' }, 'retry', 'HTTP_500'],
  [502, '<html>', 'retry', 'HTTP_502'],
])('understands the answer %i %j', async (status, body, outcome, code) => {
  expect(await resend(status, body).mailer(email)).toEqual({ outcome, code });
});

it('counts as sent when an earlier attempt with another text arrived', async () => {
  const { mailer } = resend(409, { name: 'invalid_idempotent_request' });
  expect(await mailer(email)).toEqual({ outcome: 'sent' });
});

it.each([
  [new DOMException('Too slow', 'TimeoutError'), 'TIMEOUT'],
  [new TypeError('fetch failed'), 'UNREACHABLE'],
])('tries again later after %s', async (error, code) => {
  const request = () => Promise.reject(error);
  const mailer = createMailer({ from, resendKey: 're_key', request });
  expect(await mailer(email)).toEqual({ outcome: 'retry', code });
});
