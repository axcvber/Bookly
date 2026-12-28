import { invitationToken, manageToken, type ClaimedNotification } from '@bookly/domain';
import type { EmailContent } from '@bookly/emails';
import { dateIn } from '@bookly/shared';

export interface LinkOptions {
  webUrl: string;
  filesUrl: string;
  /** BOOKING_LINK_SECRET */
  linkSecret: string;
}

/** Adds the links, which only the worker can make. Do not log the result. */
export function toEmail(
  { business, content }: Pick<ClaimedNotification, 'business' | 'content'>,
  { webUrl, filesUrl, linkSecret }: LinkOptions,
): EmailContent {
  const { logoKey, slug, isPublished, ...shown } = business;
  const link = (path: string) => new URL(path, webUrl).toString();
  const linkFor = (): string | null => {
    switch (content.kind) {
      case 'invitation':
        return link(`/invite/${invitationToken(linkSecret, content.invitationId)}`);
      case 'time_off':
        return link('/app/staff');
      case 'appointment': {
        const { isForCustomer, type, appointmentId, startsAt } = content;
        if (!isForCustomer) {
          return link(`/app/calendar?date=${dateIn(business.timezone, startsAt)}`);
        }
        if (type !== 'cancelled') return link(`/manage/${manageToken(linkSecret, appointmentId)}`);
        return isPublished ? link(`/b/${slug}`) : null;
      }
    }
  };
  return {
    business: { ...shown, logoUrl: logoKey && `${filesUrl}/${logoKey}` },
    // Only a cancelled appointment can be without one.
    content: { ...content, link: linkFor() } as EmailContent['content'],
  };
}
