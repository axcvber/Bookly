import type { SendResult } from '@bookly/domain';
import type { WrittenEmail } from '@bookly/emails';
import { z } from 'zod';

/** Injection token, because `Mailer` is a type. */
export const MAILER = Symbol('MAILER');

export interface Email extends WrittenEmail {
  /** The same for every attempt, so that nobody gets it twice. */
  id: string;
  to: string;
  /** The business, in front of our address. */
  fromName: string;
  /** Where answers go. */
  replyTo: string | null;
}

/** Never throws: what went wrong is in the result. */
export type Mailer = (email: Email) => Promise<SendResult>;

interface MailerOptions {
  from: string;
  resendKey?: string | undefined;
  mailpitUrl?: string | undefined;
  /** For the tests. */
  request?: typeof fetch;
}

const TIMEOUT_MS = 15_000;

export function createMailer({
  from,
  resendKey,
  mailpitUrl,
  request = fetch,
}: MailerOptions): Mailer {
  const post = async (url: string, headers: Record<string, string>, body: object) => {
    const response = await request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { status: response.status, body: await response.json().catch(() => undefined) };
  };

  const send: Mailer = resendKey
    ? async ({ id, to, fromName, replyTo, subject, html, text, attachments }) => {
        const answer = await post(
          'https://api.resend.com/emails',
          { authorization: `Bearer ${resendKey}`, 'idempotency-key': id },
          {
            ...{ from: `"${nameFor(fromName)}" <${from}>`, to: [to] },
            ...{ subject, html, text },
            ...(replyTo && { reply_to: replyTo }),
            attachments: attachments.map(({ filename, contentType, content }) => ({
              ...{ filename, content_type: contentType, content: base64(content) },
            })),
          },
        );
        return resultOf(answer);
      }
    : async ({ to, fromName, replyTo, subject, html, text, attachments }) => {
        const { status } = await post(
          new URL('/api/v1/send', mailpitUrl).toString(),
          {},
          {
            ...{ From: { Email: from, Name: nameFor(fromName) }, To: [{ Email: to }] },
            ...{ Subject: subject, HTML: html, Text: text },
            Attachments: attachments.map(({ filename, contentType, content }) => ({
              ...{ Filename: filename, ContentType: contentType, Content: base64(content) },
            })),
            ...(replyTo && { ReplyTo: [{ Email: replyTo }] }),
          },
        );
        return status === 200 ? { outcome: 'sent' } : { outcome: 'retry', code: `HTTP_${status}` };
      };

  return async (email) => {
    try {
      return await send(email);
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError';
      return { outcome: 'retry', code: isTimeout ? 'TIMEOUT' : 'UNREACHABLE' };
    }
  };
}

const base64 = (content: string) => Buffer.from(content).toString('base64');

/** Without what could end the name or start another address. */
const nameFor = (business: string) =>
  `${business.replaceAll(/[\p{Cc}"\\<>\s]+/gu, ' ').trim()} via Bookly`;

// The names of Resend's errors are fixed. Its messages can quote addresses.
const errorSchema = z.object({ name: z.string().regex(/^[a-z0-9_]{1,60}$/) });

/** By https://resend.com/docs/api-reference/errors */
function resultOf({ status, body }: { status: number; body: unknown }): SendResult {
  if (status >= 200 && status < 300) return { outcome: 'sent' };
  const code = errorSchema.safeParse(body).data?.name ?? `HTTP_${status}`;
  // An earlier attempt arrived although we did not hear of it, and since then
  // something in the text has changed.
  if (code === 'invalid_idempotent_request') return { outcome: 'sent' };
  if (code === 'daily_quota_exceeded' || code === 'monthly_quota_exceeded') {
    return { outcome: 'quota', code };
  }
  if (status === 400 || status === 422) return { outcome: 'refused', code };
  return { outcome: 'retry', code };
}
