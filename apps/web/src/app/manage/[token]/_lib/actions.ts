'use server';

import { moveAppointmentSchema, type MoveAppointmentInput } from '@bookly/shared';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ApiError } from '@/lib/api/client';
import { apiErrorMessage } from '@/lib/api/error-messages';
import { manageApi } from '@/lib/api/public-api';
import { runChange } from '@/lib/api/run-change';

/** Returns what went wrong, or nothing. The API checks what the link still allows. */
export async function cancelAppointment(token: string): Promise<string | undefined> {
  return runChange(() =>
    manageApi(z.string().parse(token), '/cancel', { method: 'POST', response: z.undefined() }),
  );
}

export interface MoveResult {
  error?: string;
  /** Someone else got the time. */
  isTaken?: boolean;
}

export async function moveAppointment(
  token: string,
  input: MoveAppointmentInput,
): Promise<MoveResult> {
  const body = moveAppointmentSchema.parse(input);
  try {
    await manageApi(z.string().parse(token), '/move', {
      ...{ method: 'POST', body, response: z.undefined() },
    });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'SLOT_TAKEN') return { isTaken: true };
    // The page can be old: it may be cancelled, or too late by now.
    if (!error.isUnexpected) refresh();
    return { error: apiErrorMessage(error) };
  }
  refresh();
  return {};
}
