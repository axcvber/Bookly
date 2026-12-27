import { useState, type ReactNode } from 'react';
import { OverlapDialog, type OverlapList } from '@/components/schedule/overlap-dialog';
import type { ScheduleResult } from '@/lib/schedules/change-schedule';

interface Question {
  overlaps: OverlapList;
  answer: (isAccepted: boolean) => void;
}

/**
 * Runs a change of the schedule and asks when it would leave appointments outside.
 * Show `dialog` inside of the form, so that closing it does not close the form, too.
 */
export function useOverlapCheck(): {
  dialog: ReactNode;
  /** When people go back, the result still has the appointments: nothing was saved. */
  check: <T extends ScheduleResult>(run: (acceptedKey?: string) => Promise<T>) => Promise<T>;
} {
  const [question, setQuestion] = useState<Question>();
  const [isSaving, setIsSaving] = useState(false);

  const check = async <T extends ScheduleResult>(run: (acceptedKey?: string) => Promise<T>) => {
    let result = await run();
    // Again if someone books in the meantime, because then the list is another one.
    while (result.overlaps) {
      const { overlaps } = result;
      setIsSaving(false);
      const isAccepted = await new Promise<boolean>((answer) => setQuestion({ overlaps, answer }));
      if (!isAccepted) break;
      setIsSaving(true);
      try {
        result = await run(overlaps.key);
      } catch (error) {
        setQuestion(undefined);
        throw error;
      }
    }
    setQuestion(undefined);
    return result;
  };

  const dialog = (
    <OverlapDialog
      overlaps={question?.overlaps}
      isSaving={isSaving}
      onAnswer={(isAccepted) => question?.answer(isAccepted)}
    />
  );
  return { dialog, check };
}
