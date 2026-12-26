import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ListRow } from '@/components/ui/list-row';
import { Modal, ModalFooter, ModalHeader } from '@/components/ui/modal';

/** Appointments that a change would leave outside the working time. */
export interface OverlapList {
  /** All of them. `first` can be shorter. */
  count: number;
  /** Accepts exactly these appointments. */
  key: string;
  first: { day: string; time: string; service: string; customer: string; staff: string }[];
}

interface OverlapDialogProps {
  /** Open while there are some */
  overlaps: OverlapList | undefined;
  isSaving: boolean;
  onAnswer: (isAccepted: boolean) => void;
}

/** Lists the appointments that a new schedule leaves outside, before it is saved. */
export function OverlapDialog({ overlaps, isSaving, onAnswer }: OverlapDialogProps) {
  // Still there while the dialog fades out.
  const [last, setLast] = useState(overlaps);
  if (overlaps && overlaps !== last) setLast(overlaps);
  const { count, first } = overlaps ?? last ?? { count: 0, first: [] };
  const [is, them] =
    count === 1 ? ['1 appointment is', 'It stays'] : [`${count} appointments are`, 'They stay'];
  const rest = count - first.length;
  return (
    <Modal
      open={overlaps !== undefined}
      onOpenChange={() => {
        if (!isSaving) onAnswer(false);
      }}
      className="sm:max-w-lg"
    >
      <ModalHeader
        title={`${is} outside the new working time`}
        description={`${them} booked if you save. Please contact the ${count === 1 ? 'customer' : 'customers'} if something has to change.`}
      />
      <ul aria-label="Appointments" className="flex flex-col gap-gutter-sm">
        {first.map(({ day, time, service, customer, staff }) => (
          <ListRow key={`${day} ${time} ${staff}`}>
            <div className="min-w-0 flex-1">
              <p className="text-body-strong tabular-nums">
                {day}, {time}
              </p>
              <p className="text-body-md wrap-anywhere">{customer}</p>
              <p className="text-label-md wrap-anywhere text-on-surface-variant">
                {service} with {staff}
              </p>
            </div>
          </ListRow>
        ))}
      </ul>
      {rest > 0 && <p className="text-body-md text-on-surface-variant">And {rest} more.</p>}
      <ModalFooter closeLabel="Go back">
        <Button pendingLabel={isSaving && 'Saving…'} onClick={() => onAnswer(true)}>
          Save anyway
        </Button>
      </ModalFooter>
    </Modal>
  );
}
