'use client';

import { useActionState, useState } from 'react';
import type { ProfileResponse } from '@bookly/shared';
import { EyeIcon } from 'lucide-react';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { publish } from '../_lib/publish';

interface PublishFormProps {
  profile: ProfileResponse;
  /** What comes before the slug, such as bookly.example/b/ */
  addressPrefix: string;
}

export function PublishForm({ profile, addressPrefix }: PublishFormProps) {
  const [state, action, isPending] = useActionState(publish, {});
  const value = (name: 'phone' | 'address') => state.values?.[name] ?? profile[name] ?? '';
  const [slug, setSlug] = useState(profile.slug);
  const { id, name, timezone, currency, accentColor, contactEmail, country } = profile;
  return (
    <Panel title="Before you publish">
      <Form
        {...{ state, action }}
        hidden={{
          ...{ businessId: id, name, timezone, currency },
          // Not asked for here, so they stay as they are.
          ...{ accentColor: accentColor ?? '', contactEmail: contactEmail ?? '' },
          country: country ?? '',
        }}
        footer={
          <div className="flex flex-wrap gap-gutter-md">
            <Button type="submit" pendingLabel={isPending && 'Publishing…'}>
              Publish
            </Button>
            <Link
              href="/preview"
              target="_blank"
              className={buttonVariants({ variant: 'neutral' })}
            >
              <EyeIcon aria-hidden />
              Preview
            </Link>
          </div>
        }
      >
        <Field
          label="Web address"
          description={
            <span className="wrap-anywhere">
              {addressPrefix}
              {slug.trim().toLowerCase()}. Choose it well: links to it stop working when you change
              it later.
            </span>
          }
          error={state.fields?.['slug']}
        >
          {(control) => (
            <Input
              {...control}
              name="slug"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={60}
              value={slug}
              onChange={(event) => setSlug(event.target.value)}
              required
            />
          )}
        </Field>
        <Field
          label="Phone (optional)"
          description="Customers see it on your page."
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
        <Field
          label="Address (optional)"
          description="Where customers come to."
          error={state.fields?.['address']}
        >
          {(control) => (
            <Input
              {...control}
              name="address"
              autoComplete="street-address"
              maxLength={200}
              defaultValue={value('address')}
            />
          )}
        </Field>
      </Form>
    </Panel>
  );
}
