'use client';

import { useActionState, type ReactNode } from 'react';
import { MailIcon } from 'lucide-react';
import Link from 'next/link';
import {
  confirmEmail,
  requestPasswordReset,
  resendConfirmation,
  resetPassword,
  signIn,
  signUp,
} from '@/app/(auth)/actions';
import { AuthCard } from '@/components/auth/auth-card';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Notice } from '@/components/ui/notice';
import { PasswordInput } from '@/components/ui/password-input';
import { TextLink } from '@/components/ui/text-link';
import { NEW_PASSWORD_HINT, type FormState } from '@/lib/forms';
import { withNext } from '@/lib/redirect';

const formClass = 'flex flex-col gap-gutter-lg';
/** White fields would disappear on a white card. */
const onCard = 'bg-surface-container';

function EmailField({ state }: { state: FormState }) {
  return (
    <Field label="Email" error={state.fields?.['email']}>
      {(control) => (
        <Input
          {...control}
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.values?.['email']}
          className={onCard}
          required
        />
      )}
    </Field>
  );
}

function NewPasswordField({ label, state }: { label: string; state: FormState }) {
  const error = state.fields?.['password'];
  return (
    <Field label={label} error={error} description={error ? undefined : NEW_PASSWORD_HINT}>
      {(control) => (
        <PasswordInput
          {...control}
          name="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          className={onCard}
          required
        />
      )}
    </Field>
  );
}

/** A normal link, because it leaves the site. */
function GoogleLink({ next }: { next: string }) {
  return (
    <a href={withNext('/auth/google', next)} className={buttonVariants({ variant: 'neutral' })}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a tiny SVG gains nothing */}
      <img src="/google.svg" alt="" className="size-5" />
      Continue with Google
    </a>
  );
}

const Problem = ({ state }: { state: FormState }) =>
  state.error && <Notice tone="error" title={state.error} />;

/** Sends the confirmation email again. */
function Resend({
  email,
  next,
  variant,
}: {
  email: string;
  next: string;
  /** neutral on a white card, surface on the page */
  variant: 'neutral' | 'surface';
}) {
  const [state, action, isPending] = useActionState(resendConfirmation, {});
  return (
    <form action={action} className={formClass}>
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <Problem state={state} />
      {state.sentTo && !isPending && <Notice title="We sent a new link" />}
      <Button type="submit" variant={variant} pendingLabel={isPending && 'Sending…'}>
        Send again
      </Button>
    </form>
  );
}

const OrWithEmail = () => (
  <p className="text-center text-label-md text-on-surface-variant">or with your email</p>
);

/** Does not name the way, because anyone can enter this address. */
function AlreadyRegistered({ email, next }: { email: string; next: string }) {
  return (
    <AuthCard
      title="You already have an account"
      description={
        <>
          <strong className="text-body-strong text-on-surface">{email}</strong> is already
          registered. Sign in the way you did before.
        </>
      }
      footer={
        <Button variant="link" size="inline" onClick={() => window.location.reload()}>
          Use another email address
        </Button>
      }
    >
      <div className="flex flex-col gap-gutter-md">
        <GoogleLink next={next} />
        <Link href={withNext('/login', next)} className={buttonVariants({ variant: 'neutral' })}>
          Sign in with password
        </Link>
      </div>
    </AuthCard>
  );
}

export function LoginForm({ next, problem }: { next: string; problem?: string | undefined }) {
  const [state, action, isPending] = useActionState(signIn, problem ? { error: problem } : {});
  return (
    <AuthCard
      title="Sign in"
      footer={
        <>
          New here? <TextLink href={withNext('/signup', next)}>Create an account</TextLink>
        </>
      }
    >
      <Problem state={state} />
      {state.unconfirmed && <Resend email={state.unconfirmed} next={next} variant="neutral" />}
      <GoogleLink next={next} />
      <OrWithEmail />
      <form action={action} className={formClass}>
        <input type="hidden" name="next" value={next} />
        <EmailField state={state} />
        <Field label="Password" error={state.fields?.['password']}>
          {(control) => (
            <PasswordInput
              {...control}
              name="password"
              autoComplete="current-password"
              className={onCard}
              required
            />
          )}
        </Field>
        <Button type="submit" pendingLabel={isPending && 'Signing in…'}>
          Sign in
        </Button>
        <TextLink href="/forgot-password" className="self-center">
          Forgot your password?
        </TextLink>
      </form>
    </AuthCard>
  );
}

function CheckEmail({ email, children }: { email: string; children: ReactNode }) {
  return (
    <AuthCard
      title="Check your email"
      description={
        <>
          {children} <strong className="text-body-strong text-on-surface">{email}</strong>. It can
          take a minute. Look in your spam folder too.
        </>
      }
      footer={<TextLink href="/login">Back to sign in</TextLink>}
    >
      <MailIcon className="order-first size-8 text-primary-strong" aria-hidden />
    </AuthCard>
  );
}

export function SignUpForm({ next }: { next: string }) {
  const [state, action, isPending] = useActionState(signUp, {});
  if (state.existing) return <AlreadyRegistered email={state.existing} next={next} />;
  if (state.sentTo) {
    return (
      <div className="flex w-full max-w-md flex-col gap-gutter-lg">
        <CheckEmail email={state.sentTo}>
          Open the link we sent to finish your account. We sent it to
        </CheckEmail>
        <Resend email={state.sentTo} next={next} variant="surface" />
      </div>
    );
  }
  return (
    <AuthCard
      title="Create your account"
      footer={
        <>
          Already have an account? <TextLink href={withNext('/login', next)}>Sign in</TextLink>
        </>
      }
    >
      <Problem state={state} />
      <GoogleLink next={next} />
      <OrWithEmail />
      <form action={action} className={formClass}>
        <input type="hidden" name="next" value={next} />
        <EmailField state={state} />
        <NewPasswordField label="Password" state={state} />
        <Button type="submit" pendingLabel={isPending && 'Creating your account…'}>
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordForm() {
  const [state, action, isPending] = useActionState(requestPasswordReset, {});
  if (state.sentTo) {
    return <CheckEmail email={state.sentTo}>If there is an account, we sent a link to</CheckEmail>;
  }
  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter your email address. We send you a link to choose a new one."
      footer={<TextLink href="/login">Back to sign in</TextLink>}
    >
      <Problem state={state} />
      <form action={action} className={formClass}>
        <EmailField state={state} />
        <Button type="submit" pendingLabel={isPending && 'Sending…'}>
          Send the link
        </Button>
      </form>
    </AuthCard>
  );
}

export function ResetPasswordForm({ tokenHash }: { tokenHash: string }) {
  const [state, action, isPending] = useActionState(resetPassword, {});
  return (
    <AuthCard title="Choose a new password" description="Your other devices are signed out.">
      <Problem state={state} />
      {state.error ? (
        <TextLink href="/forgot-password">Ask for a new link</TextLink>
      ) : (
        <form action={action} className={formClass}>
          <input type="hidden" name="token_hash" value={tokenHash} />
          <NewPasswordField label="New password" state={state} />
          <Button type="submit" pendingLabel={isPending && 'Saving…'}>
            Save password
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

/** A button, because mail scanners open links and would use this one up. */
export function ConfirmEmailForm({ tokenHash, next }: { tokenHash: string; next: string }) {
  const [state, action, isPending] = useActionState(confirmEmail, {});
  return (
    <AuthCard title="Confirm your email" description="One click and your account is ready.">
      <Problem state={state} />
      {state.error ? (
        <TextLink href={withNext('/login', next)}>Go to sign in</TextLink>
      ) : (
        <form action={action} className={formClass}>
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="next" value={next} />
          <Button type="submit" pendingLabel={isPending && 'Confirming…'}>
            Confirm email
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
