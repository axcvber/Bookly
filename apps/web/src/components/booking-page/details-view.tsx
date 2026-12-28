'use client';

import { startTransition, useActionState, useRef, type RefObject } from 'react';
import type { BookedResponse, BookingPageResponse } from '@bookly/shared';
import { ChevronLeftIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { bookAppointment, type BookingState } from '@/lib/booking/book-appointment';
import { Summary } from './summary';

interface DetailsViewProps {
  business: BookingPageResponse;
  service: BookingPageResponse['services'][number];
  staffId: string | null;
  startsAt: string;
  heading: RefObject<HTMLHeadingElement | null>;
  onBooked: (booked: BookedResponse, email: string) => void;
  onTaken: (startsAt: string) => void;
  isPreview: boolean;
}

export function DetailsView(props: DetailsViewProps) {
  const { business, service, staffId, startsAt, heading, onBooked, onTaken, isPreview } = props;
  const [state, action, isPending] = useActionState(
    async (before: BookingState, form: FormData) => {
      const result = await bookAppointment(before, form);
      // Together with the new view, so that nothing jumps in between.
      startTransition(() => {
        if (result.booked) onBooked(result.booked, result.values?.['email'] ?? '');
        if (result.taken) onTaken(result.taken);
      });
      return result;
    },
    {},
  );

  // The same request again gets the same key, so it can never book twice.
  const sent = useRef({ request: '', key: '' });
  const send = (form: FormData) => {
    const email = String(form.get('email')).trim().toLowerCase();
    const request = [service.id, staffId, startsAt, email].join();
    if (sent.current.request !== request) sent.current = { request, key: crypto.randomUUID() };
    form.set('idempotencyKey', sent.current.key);
    action(form);
  };

  const value = (name: string) => state.values?.[name] ?? '';
  return (
    <div
      data-view
      className="grid scroll-mt-section items-start gap-section lg:grid-cols-[1fr_380px]"
    >
      <section
        aria-label="Your details"
        className="flex min-w-0 flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad max-lg:order-last"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-headline-md outline-none lg:text-headline-lg"
          >
            Your details
          </h2>
          <p className="text-body-md text-on-surface-variant">
            So that {business.name} knows who is coming.
          </p>
        </div>
        <Form
          {...{ state, action }}
          onSubmit={send}
          hidden={{
            ...{ slug: business.slug, serviceId: service.id, staffId: staffId ?? '', startsAt },
            ...{ priceMinor: String(service.priceMinor), currency: business.currency },
          }}
          footer={
            <>
              {isPreview && (
                <Notice title="This is where customers book">
                  Nobody can book in the preview.
                </Notice>
              )}
              <div className="flex flex-wrap justify-between gap-gutter-md max-sm:flex-col-reverse">
                <Button
                  variant="neutral"
                  disabled={isPending}
                  onClick={() => window.history.back()}
                >
                  <ChevronLeftIcon aria-hidden />
                  Back
                </Button>
                <Button type="submit" disabled={isPreview} pendingLabel={isPending && 'Booking…'}>
                  Book appointment
                </Button>
              </div>
            </>
          }
        >
          <Field label="Name" error={state.fields?.['name']}>
            {(control) => (
              <Input
                {...control}
                name="name"
                autoComplete="name"
                maxLength={100}
                defaultValue={value('name')}
                required
              />
            )}
          </Field>
          <Field label="Email" error={state.fields?.['email']}>
            {(control) => (
              <Input
                {...control}
                name="email"
                type="email"
                autoComplete="email"
                maxLength={254}
                defaultValue={value('email')}
                required
              />
            )}
          </Field>
          <Field
            label="Phone (optional)"
            description="In case something changes at short notice."
            error={state.fields?.['phone']}
          >
            {(control) => (
              <Input
                {...control}
                name="phone"
                type="tel"
                autoComplete="tel"
                maxLength={30}
                defaultValue={value('phone')}
              />
            )}
          </Field>
        </Form>
      </section>
      <div className="lg:sticky lg:top-section">
        <Summary
          {...{ business, service, startsAt }}
          staff={business.staff.find(({ id }) => id === staffId)}
        />
      </div>
    </div>
  );
}
