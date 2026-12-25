'use client';

import { useActionState } from 'react';
import { AuthCard } from '@/components/auth/auth-card';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { useFreshPage } from '@/hooks/use-fresh-page';
import { acceptInvitation } from '../_lib/actions';

export function AcceptForm({ token, email }: { token: string; email: string }) {
  const [state, action, isPending] = useActionState(acceptInvitation, {});
  useFreshPage(state.goTo);
  return (
    <AuthCard
      title="Join your team on Bookly"
      description={
        <>
          You are signed in as <strong className="text-body-strong text-on-surface">{email}</strong>
          . An invitation only works for the address it was sent to.
        </>
      }
    >
      {state.error && <Notice tone="error" title={state.error} />}
      <div className="flex flex-col gap-gutter-md">
        <form action={action} className="flex flex-col">
          <input type="hidden" name="token" value={token} />
          <Button type="submit" pendingLabel={(isPending || state.goTo) && 'Joining…'}>
            Accept invitation
          </Button>
        </form>
        <form action="/auth/signout" method="post" className="flex flex-col">
          <input type="hidden" name="next" value={`/invite/${token}`} />
          <Button type="submit" variant="neutral">
            Use another account
          </Button>
        </form>
      </div>
    </AuthCard>
  );
}
