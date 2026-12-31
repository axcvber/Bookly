'use client';

import { startTransition, useActionState, useRef, useState } from 'react';
import { type ProfileResponse, accentTokens } from '@bookly/shared';
import { BusinessHeader } from '@/components/booking/business-header';
import { ImageUpload } from '@/components/business/image-upload';
import { CountryField, CurrencyField, TimezoneField } from '@/components/business/region-fields';
import { buttonVariants } from '@/components/ui/button';
import { ColorPicker } from '@/components/ui/color-picker';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Panel } from '@/components/ui/panel';
import { TextLink } from '@/components/ui/text-link';
import { accentPresets, DEFAULT_ACCENT, isAccent } from '@/lib/theme/accent-presets';
import { updateProfile } from '@/lib/business/update-profile';
import { removeImage, saveImage } from '../_lib/profile-actions';
import { SaveRow } from '@/components/dashboard/save-row';

interface ProfileFormProps {
  profile: ProfileResponse;
  /** How many services have one, also archived. */
  prices: number;
  timezones: string[];
  currencies: { value: string; label: string }[];
  countries: { value: string; label: string }[];
  /** What comes before the slug, such as bookly.example/b/ */
  addressPrefix: string;
}

const groupClass = 'flex min-w-0 flex-col gap-gutter-lg';

export function ProfileForm({
  profile,
  prices,
  timezones,
  currencies,
  countries,
  addressPrefix,
}: ProfileFormProps) {
  const [state, action, isPending] = useActionState(updateProfile, {});
  const initial = (name: keyof ProfileResponse) => state.values?.[name] ?? profile[name] ?? '';
  const [name, setName] = useState(initial('name'));
  const [slug, setSlug] = useState(initial('slug'));
  const [address, setAddress] = useState(initial('address'));
  const [accent, setAccent] = useState(initial('accentColor') || DEFAULT_ACCENT);
  const [isChanged, setIsChanged] = useState(false);
  // Waits for an answer. It stays while the dialog closes, so that it does not empty first.
  const [question, setQuestion] = useState<Question>();
  const [isAsking, setIsAsking] = useState(false);
  const saveButton = useRef<HTMLButtonElement>(null);

  const submit = (form: FormData) => {
    const currency = String(form.get('currency'));
    const next = {
      form,
      isNewAddress: slug.trim().toLowerCase() !== profile.slug,
      ...(currency !== profile.currency && prices > 0 && { currency }),
    };
    if (!next.isNewAddress && !next.currency) return send(form);
    setQuestion(next);
    setIsAsking(true);
  };
  const send = (form: FormData) => {
    setIsChanged(false);
    startTransition(() => action(form));
  };

  return (
    <Panel title="Business profile">
      <Form
        {...{ state, action }}
        onSubmit={submit}
        onChange={() => setIsChanged(true)}
        hidden={{ businessId: profile.id }}
        className="gap-section"
        footer={
          <SaveRow
            label="Save profile"
            buttonRef={saveButton}
            {...{ state, isPending, isChanged }}
          />
        }
      >
        <div className="grid items-start gap-section lg:grid-cols-2">
          <div className={groupClass}>
            <h3 className="text-title-md">Basics</h3>
            <Field label="Business name" error={state.fields?.['name']}>
              {(control) => (
                <Input
                  {...control}
                  name="name"
                  autoComplete="organization"
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              )}
            </Field>
            <Field
              label="Web address"
              description={
                <span className="wrap-anywhere">
                  {slug.trim().toLowerCase() === profile.slug ? (
                    <>
                      Your booking page:{' '}
                      <TextLink
                        href={`/b/${profile.slug}`}
                        target="_blank"
                        className="text-label-md"
                      >
                        {addressPrefix}
                        {profile.slug}
                      </TextLink>
                    </>
                  ) : (
                    <>
                      Your booking page will be at {addressPrefix}
                      {slug.trim().toLowerCase()}
                    </>
                  )}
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
            <TimezoneField
              timezones={withCurrent(timezones, profile.timezone)}
              defaultValue={initial('timezone')}
              onValueChange={() => setIsChanged(true)}
              error={state.fields?.['timezone']}
            />
            <CurrencyField
              currencies={currencies}
              defaultValue={initial('currency')}
              onValueChange={() => setIsChanged(true)}
              error={state.fields?.['currency']}
            />
            <CountryField
              countries={countries}
              defaultValue={initial('country')}
              onValueChange={() => setIsChanged(true)}
              error={state.fields?.['country']}
            />
          </div>
          <div className={groupClass}>
            <div className="flex flex-col gap-gutter-xs">
              <h3 className="text-title-md">Contact</h3>
              <p className="text-body-md text-on-surface-variant">
                Everyone can see this on your booking page. You can leave it empty.
              </p>
            </div>
            <Field label="Address" error={state.fields?.['address']}>
              {(control) => (
                <Input
                  {...control}
                  name="address"
                  autoComplete="street-address"
                  maxLength={200}
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                />
              )}
            </Field>
            <Field label="Phone" error={state.fields?.['phone']}>
              {(control) => (
                <Input
                  {...control}
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  maxLength={30}
                  defaultValue={initial('phone')}
                />
              )}
            </Field>
            <Field label="Contact email" error={state.fields?.['contactEmail']}>
              {(control) => (
                <Input
                  {...control}
                  name="contactEmail"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  defaultValue={initial('contactEmail')}
                />
              )}
            </Field>
          </div>
        </div>
        <div className="grid items-start gap-section lg:grid-cols-2">
          <div className={groupClass}>
            <h3 className="text-title-md">Look</h3>
            <ImageUpload
              use="logo"
              shape="square"
              onSave={(form) => saveImage(profile.id, 'logo', form)}
              onRemove={() => removeImage(profile.id, 'logo')}
              label="Logo"
              description="Square works best. Saved as soon as you choose it."
              src={profile.logoUrl}
            />
            <ImageUpload
              use="cover"
              shape="wide"
              onSave={(form) => saveImage(profile.id, 'cover', form)}
              onRemove={() => removeImage(profile.id, 'cover')}
              label="Cover photo"
              description="A wide photo at the top of your booking page. Saved as soon as you choose it."
              src={profile.coverUrl}
            />
            <ColorPicker
              label="Accent colour"
              name="accentColor"
              options={accentPresets}
              value={accent}
              onValueChange={(value) => {
                setAccent(value);
                setIsChanged(true);
              }}
              error={state.fields?.['accentColor']}
            />
          </div>
          <Preview
            name={name}
            address={address}
            accent={accent}
            logo={profile.logoUrl}
            cover={profile.coverUrl}
          />
        </div>
      </Form>
      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        {...questionTexts(question)}
        pendingLabel="Saving…"
        variant="default"
        onConfirm={async () => {
          if (question) send(question.form);
          return undefined;
        }}
        returnFocusTo={saveButton}
      >
        {question?.isNewAddress && (
          <span className="block">
            Links to {addressPrefix}
            {profile.slug} stop working, also on printed cards and in emails you already sent.
          </span>
        )}
        {question?.currency && (
          <span className="block not-first:mt-gutter-md">
            Your prices keep their numbers: 85 {profile.currency} becomes 85 {question.currency}.
            This changes {prices === 1 ? '1 price' : `${prices} prices`}. Check them on the Services
            page afterwards. Where customers could not pay online any more, they pay at the
            appointment. Appointments that are already booked keep their price and currency.
          </span>
        )}
      </ConfirmDialog>
    </Panel>
  );
}

interface Question {
  form: FormData;
  isNewAddress: boolean;
  /** Only when it changes and there are prices. */
  currency?: string;
}

function questionTexts(question: Question | undefined) {
  if (!question?.currency) {
    return { title: 'Change your web address?', confirmLabel: 'Change address' };
  }
  return question.isNewAddress
    ? { title: 'Change your web address and currency?', confirmLabel: 'Change both' }
    : { title: `Change your currency to ${question.currency}?`, confirmLabel: 'Change currency' };
}

/** Browsers and servers do not know exactly the same time zones. */
const withCurrent = (options: string[], current: string) =>
  options.includes(current) ? options : [current, ...options];

interface PreviewProps {
  name: string;
  address: string;
  accent: string;
  logo: string | null;
  cover: string | null;
}

/** Only here, so that the dashboard itself keeps its colours. */
function Preview({ accent, ...header }: PreviewProps) {
  // While a code is being typed, the last complete one stays.
  const [shown, setShown] = useState(isAccent(accent) ? accent : DEFAULT_ACCENT);
  if (isAccent(accent) && accent !== shown) setShown(accent);
  return (
    <div role="group" aria-label="Preview" className="flex min-w-0 flex-col gap-2">
      <p className="text-label-md">Preview of your booking page</p>
      <div
        style={accentTokens(shown) as React.CSSProperties}
        className="flex flex-col gap-gutter-md rounded-panel bg-background p-gutter-lg"
      >
        <BusinessHeader {...header} />
        {/* Looks like the real thing, but does nothing. */}
        <div className="grid grid-cols-2 gap-gutter-sm text-title-md" aria-hidden>
          <span className="rounded-tile bg-primary p-gutter-lg text-center text-on-primary">
            13:15
          </span>
          <span className="rounded-tile bg-surface-container-lowest p-gutter-lg text-center">
            14:30
          </span>
          <span className={buttonVariants({ className: 'pointer-events-none col-span-2' })}>
            Continue
          </span>
        </div>
      </div>
    </div>
  );
}
