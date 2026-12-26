import { MailIcon, MapPinIcon, PhoneIcon } from 'lucide-react';
import { TextLink } from '@/components/ui/text-link';

export interface Contact {
  address: string | null;
  phone: string | null;
  contactEmail: string | null;
}

/** How to reach a business. Shows nothing when it gave no details. */
export function ContactDetails({ address, phone, contactEmail }: Contact) {
  if (!address && !phone && !contactEmail) return null;
  const row = 'flex items-center gap-gutter-sm wrap-anywhere';
  const icon = 'size-5 shrink-0 text-on-surface-variant';
  return (
    <ul aria-label="Contact" className="flex flex-col gap-gutter-sm text-body-md">
      {phone && (
        <li className={row}>
          <PhoneIcon className={icon} aria-hidden />
          <TextLink href={`tel:${phone.replace(/[^+\d]/g, '')}`}>{phone}</TextLink>
        </li>
      )}
      {contactEmail && (
        <li className={row}>
          <MailIcon className={icon} aria-hidden />
          <TextLink href={`mailto:${contactEmail}`}>{contactEmail}</TextLink>
        </li>
      )}
      {address && (
        <li className={row}>
          <MapPinIcon className={icon} aria-hidden />
          {address}
        </li>
      )}
    </ul>
  );
}
