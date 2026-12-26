import ida from '../../../../../../../docs/design/screens/images/ida.jpg';
import maren from '../../../../../../../docs/design/screens/images/maren.jpg';
import nadia from '../../../../../../../docs/design/screens/images/nadia.jpg';
import soren from '../../../../../../../docs/design/screens/images/soren.jpg';
import studio from '../../../../../../../docs/design/screens/images/studio.jpg';
import type { CalendarStaff } from '@/components/calendar/calendar-grid';

export const photos = {
  maren: maren.src,
  soren: soren.src,
  nadia: nadia.src,
  ida: ida.src,
  studio: studio.src,
};

const at = (time: string) => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
};
const span = (start: string, end: string) => ({ start: at(start), end: at(end) });

/** The same day as in the calendar mock. */
export const staff: CalendarStaff[] = [
  {
    id: 'maren',
    name: 'Maren',
    photo: photos.maren,
    appointments: [
      {
        id: 'm1',
        ...span('09:00', '10:00'),
        customer: 'Astrid Lindqvist',
        service: 'Architectural haircut',
        status: 'completed',
        bufferMinutes: 15,
      },
      {
        id: 'm2',
        ...span('11:30', '12:15'),
        customer: 'Signe Hald',
        service: 'Architectural haircut',
        status: 'confirmed',
        bufferMinutes: 15,
      },
      {
        id: 'm3',
        ...span('14:30', '15:30'),
        customer: 'Clara Nørgaard',
        service: 'Scalp therapy',
        status: 'confirmed',
        bufferMinutes: 15,
      },
    ],
  },
  {
    id: 'soren',
    name: 'Soren',
    photo: photos.soren,
    appointments: [
      {
        id: 's1',
        ...span('09:30', '10:15'),
        customer: 'Kasper Møller',
        service: 'Scissor cut',
        status: 'cancelled',
      },
      {
        id: 's2',
        ...span('11:30', '12:30'),
        customer: 'Emil Krogh',
        service: 'Architectural haircut',
        status: 'confirmed',
        bufferMinutes: 15,
      },
      {
        id: 's3',
        ...span('14:00', '15:00'),
        customer: 'Henrik Lind',
        service: 'Scalp therapy',
        status: 'confirmed',
        bufferMinutes: 15,
      },
    ],
  },
  {
    id: 'nadia',
    name: 'Nadia',
    photo: photos.nadia,
    appointments: [
      {
        id: 'n1',
        ...span('10:30', '11:30'),
        customer: 'Freja Holm',
        service: 'Balayage & gloss',
        status: 'held',
        statusLabel: 'Held, 8 min',
        bufferMinutes: 15,
      },
      {
        id: 'n2',
        ...span('13:30', '14:30'),
        customer: 'Maja Vester',
        service: 'Architectural haircut',
        status: 'confirmed',
        bufferMinutes: 15,
      },
      {
        id: 'n3',
        ...span('16:00', '17:00'),
        customer: 'Laura Bjerre',
        service: 'Scalp therapy',
        status: 'confirmed',
      },
    ],
  },
  {
    id: 'ida',
    name: 'Ida',
    photo: photos.ida,
    appointments: [
      {
        id: 'i1',
        ...span('09:00', '10:00'),
        customer: 'Mikkel Vestergaard',
        service: 'Scalp therapy',
        status: 'no_show',
      },
      {
        id: 'i2',
        ...span('10:30', '11:15'),
        customer: 'Sofie Dalgaard',
        service: 'Scissor cut',
        status: 'completed',
        bufferMinutes: 15,
      },
    ],
    timeOff: [span('13:00', '20:00')],
  },
];

/** What the mock does not show: more staff than colours, short and overlapping. */
export const busyStaff: CalendarStaff[] = [
  ...staff,
  {
    id: 'theodora',
    name: 'Theodora Papadopoulou-Lindqvist',
    appointments: [
      {
        id: 't1',
        ...span('09:00', '09:15'),
        customer: 'Bo Dam',
        service: 'Fringe trim',
        status: 'confirmed',
      },
      {
        id: 't2',
        ...span('09:15', '09:45'),
        customer: 'Alexandra Konstantinopoulou',
        service: 'Fringe trim',
        status: 'no_show',
      },
      {
        id: 't3',
        ...span('10:00', '10:45'),
        customer: 'Alexandra Konstantinopoulou',
        service: 'Haircut',
        status: 'confirmed',
      },
      {
        id: 't4',
        ...span('11:00', '12:00'),
        customer: 'Alexandra Konstantinopoulou',
        service: 'Architectural haircut and blow-dry',
        status: 'held',
        statusLabel: 'Held, 2 min',
      },
    ],
  },
  {
    id: 'oskar',
    name: 'Oskar',
    appointments: [
      {
        id: 'o1',
        ...span('09:30', '10:30'),
        customer: 'Liva Bach',
        service: 'Haircut',
        status: 'cancelled',
      },
      {
        id: 'o2',
        ...span('10:00', '11:00'),
        customer: 'Noah Friis',
        service: 'Haircut',
        status: 'cancelled',
      },
      {
        id: 'o3',
        ...span('10:00', '11:00'),
        customer: 'Ella Skov',
        service: 'Scalp therapy',
        status: 'confirmed',
        bufferMinutes: 5,
      },
      {
        id: 'o4',
        ...span('12:00', '12:45'),
        customer: 'Alexandra Konstantinopoulou',
        service: 'Haircut',
        status: 'cancelled',
      },
      {
        id: 'o5',
        ...span('13:00', '14:00'),
        customer: 'Liva Bach',
        service: 'Haircut',
        status: 'cancelled',
      },
      {
        id: 'o6',
        ...span('13:30', '14:15'),
        customer: 'Noah Friis',
        service: 'Haircut',
        status: 'cancelled',
      },
      {
        id: 'o7',
        ...span('14:30', '15:00'),
        customer: 'Kasper Møller',
        service: 'Haircut',
        status: 'cancelled',
      },
      {
        id: 'o8',
        ...span('15:15', '15:30'),
        customer: 'Bo Dam',
        service: 'Haircut',
        status: 'cancelled',
      },
    ],
  },
];

export const overlaps = {
  ...{ count: 14, key: 'example' },
  first: [
    {
      ...{ day: 'Tue 22 December', time: '16:30–17:15', service: 'Architectural haircut' },
      ...{ customer: 'Signe Hald', staff: 'Maren' },
    },
    {
      ...{ day: 'Wed 23 December', time: '17:00–18:00', service: 'Scalp therapy' },
      ...{ customer: 'Clara Nørgaard', staff: 'Soren' },
    },
  ],
};
