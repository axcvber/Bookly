import ida from '../../../../../../../docs/design/screens/images/ida.jpg';
import maren from '../../../../../../../docs/design/screens/images/maren.jpg';
import nadia from '../../../../../../../docs/design/screens/images/nadia.jpg';
import soren from '../../../../../../../docs/design/screens/images/soren.jpg';
import studio from '../../../../../../../docs/design/screens/images/studio.jpg';
import type { AppointmentInfo } from '@/components/calendar/appointment-details';
import type { CalendarColumn } from '@/components/calendar/calendar-grid';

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
export const staff: CalendarColumn[] = [
  {
    id: 'maren',
    name: 'Maren',
    color: 'blue',
    isToday: true,
    person: { photo: photos.maren },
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
    color: 'violet',
    isToday: true,
    person: { photo: photos.soren },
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
    color: 'berry',
    isToday: true,
    person: { photo: photos.nadia },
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
    color: 'orange',
    isToday: true,
    person: { photo: photos.ida },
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
export const busyStaff: CalendarColumn[] = [
  ...staff,
  {
    id: 'theodora',
    name: 'Theodora Papadopoulou-Lindqvist',
    color: 'gold',
    isToday: true,
    person: {},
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
      {
        id: 't5',
        ...span('12:15', '12:45'),
        customer: 'Bo Dam',
        service: 'Fringe trim',
        status: 'cancelled',
      },
    ],
  },
  {
    id: 'oskar',
    name: 'Oskar',
    color: 'blue',
    isToday: true,
    person: {},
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
      {
        id: 'o9',
        ...span('16:00', '17:00'),
        customer: 'Mikkel Vestergaard',
        service: 'Haircut',
        status: 'no_show',
      },
      {
        id: 'o10',
        ...span('16:15', '17:00'),
        customer: 'Ella Skov',
        service: 'Haircut',
        status: 'confirmed',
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

const weekday = (id: string, name: string, more: Partial<CalendarColumn> = {}): CalendarColumn => ({
  ...{ id, name, color: 'violet', appointments: [], ...more },
});

/** One person, with buffers on both sides, a holiday and something past midnight. */
export const week: CalendarColumn[] = [
  weekday('w1', 'Mon 21', {
    appointments: [
      {
        ...{ id: 'w1a', ...span('09:30', '10:30'), customer: 'Emil Krogh', service: 'Colour' },
        ...{ status: 'completed', bufferBeforeMinutes: 15, bufferMinutes: 15 },
      },
    ],
  }),
  weekday('w2', 'Tue 22', {
    isToday: true,
    appointments: [
      {
        ...{ id: 'w2a', ...span('10:00', '10:45'), customer: 'Signe Hald', service: 'Haircut' },
        ...{ status: 'confirmed', bufferBeforeMinutes: 5 },
      },
      {
        ...{ id: 'w2b', ...span('19:00', '20:00'), customer: 'Liva Bach', service: 'Haircut' },
        ...{ status: 'confirmed', time: '19:00–01:00' },
      },
    ],
  }),
  weekday('w3', 'Wed 23', { timeOff: [{ ...span('13:00', '20:00') }] }),
  weekday('w4', 'Thu 24', {
    timeOff: [{ ...span('08:00', '20:00'), title: 'Holiday', time: 'All day' }],
  }),
  weekday('w5', 'Fri 25'),
  weekday('w6', 'Sat 26'),
  weekday('w7', 'Sun 27'),
];

const signe: AppointmentInfo = {
  ...{ id: 'm2', status: 'confirmed', time: '11:30–12:15', day: 'Tue 22 December' },
  ...{ length: '45 min + 15 min buffer', customer: 'Signe Hald', phone: '+45 28 41 90 12' },
  ...{ email: 'signe@example.com', service: 'Architectural haircut', price: '€85', paid: '€20' },
  ...{ staff: 'Maren', staffId: 'maren', serviceId: 'haircut' },
  startsAt: '2026-12-22T10:30:00Z',
  ...{ hasEmail: true, customerId: 'signe' },
};
export const details: AppointmentInfo[] = [
  signe,
  { ...signe, id: 'd2', status: 'held', paid: null },
  { ...signe, id: 'd3', status: 'no_show', phone: null },
  { ...signe, id: 'd4', status: 'cancelled', email: null },
];
