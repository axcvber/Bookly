'use client';

import { useRef, useState, type ReactNode } from 'react';
import { addDays, weekdayOf } from '@bookly/shared';
import {
  CalendarPlusIcon,
  CalendarXIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ClockIcon,
  LogOutIcon,
  MessageSquareIcon,
  PlusIcon,
  SettingsIcon,
} from 'lucide-react';
import { AccentStyle } from '@/components/accent-style';
import { AuthCard } from '@/components/auth/auth-card';
import { BookingSummary } from '@/components/booking/booking-summary';
import { ChoiceGroup } from '@/components/booking/choice-group';
import { BookingBar } from '@/components/booking/booking-bar';
import { ContactDetails } from '@/components/booking/contact-details';
import { DaySelector } from '@/components/booking/day-selector';
import { ServiceTile } from '@/components/booking/service-tile';
import { StaffOption } from '@/components/booking/staff-option';
import { timeGrid, TimeTile } from '@/components/booking/time-tile';
import { AppointmentDetails } from '@/components/calendar/appointment-details';
import { CalendarGrid } from '@/components/calendar/calendar-grid';
import { ArchivedList } from '@/components/dashboard/archived-list';
import { toDayHours, type DayHours } from '@/components/schedule/day-hours';
import { DayRow, DayRowScale } from '@/components/schedule/day-row';
import { DayTimeline, HourScale } from '@/components/schedule/day-timeline';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { OverlapDialog } from '@/components/schedule/overlap-dialog';
import { Combobox } from '@/components/ui/combobox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CopyField } from '@/components/ui/copy-field';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DatePicker } from '@/components/ui/date-picker';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ListRow } from '@/components/ui/list-row';
import { Modal, ModalFooter, ModalForm, ModalHeader } from '@/components/ui/modal';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { PasswordInput } from '@/components/ui/password-input';
import { Progress } from '@/components/ui/progress';
import { SaveBar } from '@/components/ui/save-bar';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { TimeInput } from '@/components/ui/time-input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { BusinessHeader } from '@/components/booking/business-header';
import { CheckboxGroup } from '@/components/ui/checkbox-group';
import { ColorPicker } from '@/components/ui/color-picker';
import { ImageField } from '@/components/ui/image-field';
import { accentPresets } from '@/lib/theme/accent-presets';
import { cn } from '@/lib/cn';
import { formatMoney } from '@/lib/format';
import { busyStaff, details, photos, staff, overlaps, week } from '../_lib/data';

const accents = [
  { value: 'default', label: 'Deep Jade' },
  { value: '#ffd400', label: 'Yellow' },
  { value: '#e0637c', label: 'Rose' },
  { value: '#1d4ed8', label: 'Blue' },
];

const services = [
  {
    value: 'haircut',
    name: 'Architectural haircut',
    duration: '45 min',
    price: formatMoney(8500, 'EUR', 'en-IE'),
  },
  {
    value: 'scalp',
    name: 'Scalp therapy',
    duration: '60 min',
    price: formatMoney(11000, 'EUR', 'en-IE'),
  },
  {
    value: 'fringe',
    name: 'Fringe and neck trim',
    duration: '30 min',
    price: formatMoney(4500, 'EUR', 'en-IE'),
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = title.toLowerCase().replace(/\W+/g, '-');
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex flex-col gap-gutter-lg">
      <h2 id={`${id}-title`} className="text-headline-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Example({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-gutter-sm">
      <p className="text-label-md text-on-surface-variant">{title}</p>
      {children}
    </div>
  );
}

const row = 'flex flex-wrap items-center gap-gutter-md';

export function Gallery() {
  const [accent, setAccent] = useState('default');
  return (
    <main className="mx-auto flex max-w-booking flex-col gap-12 px-page-margin py-section">
      {accent !== 'default' && <AccentStyle color={accent} />}
      <header className="flex flex-col gap-gutter-lg">
        <h1 className="text-display-lg-mobile sm:text-display-lg">Components</h1>
        <Example title="Try a business accent colour. Deep Jade is the default; the others are only examples to test with.">
          <div className="max-w-full overflow-x-auto rounded-panel bg-surface-container-lowest p-gutter-md">
            <SegmentedControl
              label="Accent colour"
              value={accent}
              onValueChange={setAccent}
              options={accents}
            />
          </div>
        </Example>
      </header>
      <Section title="Top of a booking page">
        <BusinessHeader name="Atelier Nord" address="Bredgade 42, København" cover={photos.studio}>
          <Badge variant="neutral">
            <ClockIcon aria-hidden /> Open until 20:00
          </Badge>
        </BusinessHeader>
        <BusinessHeader
          name="Without a cover photo and with a rather long name"
          logo={photos.maren}
        />
      </Section>
      <BookingExamples />
      <ButtonExamples />
      <FormExamples />
      <ScheduleExamples />
      <FeedbackExamples />
      <OverlayExamples />
      <CalendarExamples />
    </main>
  );
}

function BookingExamples() {
  const [service, setService] = useState<string | null>('haircut');
  const [person, setPerson] = useState<string | null>('maren');
  const [day, setDay] = useState<string | null>('2026-12-22');
  const [week, setWeek] = useState('2026-12-21');
  const [isBarOpen, setIsBarOpen] = useState(false);
  const [time, setTime] = useState<string | null>('13:15');
  const [other, setOther] = useState<string | null>('long');
  return (
    <div className="grid items-start gap-section lg:grid-cols-[1fr_380px]">
      <div className="flex min-w-0 flex-col gap-section">
        <Section title="Choose a service">
          <ChoiceGroup
            label="Service"
            value={service}
            onValueChange={setService}
            className="grid gap-gutter-sm sm:gap-gutter-md"
          >
            {services.map((item) => (
              <ServiceTile key={item.value} {...item} />
            ))}
          </ChoiceGroup>
        </Section>
        <Section title="Who would you like?">
          <ChoiceGroup
            label="Staff"
            value={person}
            onValueChange={setPerson}
            className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4 sm:gap-gutter-md"
          >
            <StaffOption value="any" name="Anyone available" isAnyone />
            <StaffOption value="maren" name="Maren" photo={photos.maren} />
            <StaffOption value="soren" name="Soren" photo={photos.soren} />
            <StaffOption value="nadia" name="Nadia" photo={photos.nadia} />
          </ChoiceGroup>
        </Section>
        <Section title="Pick a time">
          <DaySelector
            week={week}
            onWeekChange={setWeek}
            day={day}
            onDayChange={setDay}
            onPick={(date) => {
              setWeek(addDays(date, 1 - weekdayOf(date)));
              setDay(date);
            }}
            today="2026-12-22"
            lastDay="2027-02-20"
            freeDays={
              week === '2026-12-21' ? ['2026-12-22', '2026-12-23', '2026-12-26'] : undefined
            }
          />
          <ChoiceGroup
            label="Time"
            value={time}
            onValueChange={setTime}
            className="flex flex-col gap-gutter-lg"
          >
            {[
              ['Morning', '10:45', '11:30'],
              ['Afternoon', '13:15', '14:30', '16:00'],
              ['Evening', '18:30', '19:15'],
            ].map(([part, ...times]) => (
              <Example key={part} title={part ?? ''}>
                <div className={timeGrid}>
                  {times.map((value) => (
                    <TimeTile key={value} value={value} time={value} />
                  ))}
                </div>
              </Example>
            ))}
          </ChoiceGroup>
        </Section>
        <Section title="Tiles, other cases">
          <ChoiceGroup
            label="Other cases"
            value={other}
            onValueChange={setOther}
            className="grid gap-gutter-sm sm:gap-gutter-md"
          >
            <ServiceTile
              value="long"
              name="Architectural haircut with blow-dry, scalp massage and a consultation for new customers"
              duration="2 h 15 min"
              price={formatMoney(12345000, 'JPY', 'en-US')}
            />
            <ServiceTile
              value="other"
              description="With a massage and a mask, also for sensitive skin."
              name="Behandling for følsom hovedbund"
              duration="60 min"
              price={formatMoney(124950, 'DKK', 'da-DK')}
            />
            <ServiceTile value="off" name="Not available" duration="60 min" price="€110" disabled />
            <div className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4 sm:gap-gutter-md">
              <StaffOption value="no-photo" name="Theodora Papadopoulou-Lindqvist" />
              <StaffOption value="away" name="Ida" photo={photos.ida} disabled />
              <TimeTile value="taken" time="17:15" disabled />
            </div>
          </ChoiceGroup>
        </Section>
      </div>
      <div className="lg:sticky lg:top-section">
        <BookingSummary
          {...(time && {
            ...{ time: '13:15–14:00', day: 'Tue 22 December' },
            staff: { name: 'Maren', photo: photos.maren },
          })}
          service="Architectural haircut"
          total={{ label: 'Total', amount: '€85' }}
          lines={[
            { label: 'Deposit today', amount: '€25' },
            { label: 'At the studio', amount: '€60' },
          ]}
          note="Free cancellation up to 24 hours before"
        >
          <Button className="w-full" onClick={() => setIsBarOpen(!isBarOpen)}>
            Show the bar for phones
          </Button>
        </BookingSummary>
        <div className="mt-gutter-lg flex flex-col gap-gutter-lg">
          <Button variant="surface" onClick={() => setTime(null)}>
            Clear the time
          </Button>
          <ContactDetails
            address="Bredgade 42, København"
            phone="+45 12 34 56 78"
            contactEmail="hello@example.com"
          />
        </div>
        {isBarOpen && (
          <BookingBar
            time="Tue 22 December, 13:15"
            detail="€85"
            onContinue={() => setIsBarOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

function ButtonExamples() {
  const [isSaving, setIsSaving] = useState(false);
  const [view, setView] = useState('day');
  const variants = ['default', 'secondary', 'neutral', 'destructive', 'ghost', 'link'] as const;
  const names = ['Continue', 'Reschedule', 'Discard', 'Cancel', 'Not now', 'Use the booking form'];
  return (
    <Section title="Buttons">
      <div className="flex flex-col gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad">
        <Example title="Default">
          <div className={row}>
            {variants.map((variant, index) => (
              <Button key={variant} variant={variant}>
                {names[index]}
              </Button>
            ))}
          </div>
        </Example>
        <Example title="Disabled">
          <div className={row}>
            {variants.map((variant, index) => (
              <Button key={variant} variant={variant} disabled>
                {names[index]}
              </Button>
            ))}
          </div>
        </Example>
        <Example title="With an icon, icon only, busy">
          <div className={row}>
            <Button>
              <CalendarPlusIcon aria-hidden />
              New appointment
            </Button>
            <Button variant="secondary">
              <MessageSquareIcon aria-hidden />
              Book by chat
            </Button>
            <Button variant="neutral" size="icon" aria-label="Previous day">
              <ChevronLeftIcon />
            </Button>
            <Button pendingLabel={isSaving && 'Saving…'} onClick={() => setIsSaving(true)}>
              Save
            </Button>
          </div>
        </Example>
        <Example title="View switch">
          <div>
            <SegmentedControl
              label="View"
              value={view}
              onValueChange={setView}
              options={[
                { value: 'day', label: 'Day' },
                { value: 'week', label: 'Week' },
              ]}
            />
          </div>
        </Example>
      </div>
    </Section>
  );
}

const savedCustomers = [
  { id: 'signe', label: 'Signe Hald', detail: '+45 28 41 90 12 · signe@example.com' },
  { id: 'sofie', label: 'Sofie Dalgaard' },
];

function ComboboxExample(control: { id: string }) {
  const [value, setValue] = useState('');
  return (
    <Combobox
      {...control}
      listLabel="Saved customers"
      value={value}
      onValueChange={setValue}
      suggestions={savedCustomers.filter(
        ({ label }) => value && label.toLowerCase().startsWith(value.toLowerCase()),
      )}
      onSelect={({ label }) => setValue(label)}
    />
  );
}

const dayWindow = { startMin: 480, endMin: 1200 };
const exampleDays: Record<string, DayHours> = {
  Monday: toDayHours([
    { startMin: 540, endMin: 750 },
    { startMin: 795, endMin: 1080 },
  ]),
  Wednesday: {
    ...toDayHours([{ startMin: 540, endMin: 1080 }]),
    breaks: [{ start: '13:30', end: '13:00' }],
  },
  Friday: { ...toDayHours([{ startMin: 540, endMin: 1080 }]), end: '08:00' },
  Saturday: toDayHours([{ startMin: 570, endMin: 930 }]),
  Sunday: toDayHours([]),
};

function ScheduleExamples() {
  const [week, setWeek] = useState(exampleDays);
  return (
    <Section title="Working hours">
      <Panel title="Weekly hours">
        <DayRowScale window={dayWindow} />
        <ul className="flex flex-col gap-gutter-sm">
          {Object.entries(week).map(([name, day]) => (
            <DayRow
              key={name}
              {...{ name, day, window: dayWindow }}
              onChange={(next) => setWeek({ ...week, [name]: next })}
            />
          ))}
        </ul>
      </Panel>
      <Example title="Only to read">
        <div className="px-gutter-lg">
          <HourScale window={dayWindow} />
          <DayTimeline
            shifts={[
              { startMin: 600, endMin: 630 },
              { startMin: 660, endMin: 900 },
            ]}
            window={dayWindow}
          />
        </div>
      </Example>
      <Example title="A bar with changes, and after a mistake">
        <SaveBar onSave={() => {}} onDiscard={() => {}} />
        <SaveBar
          isDisabled
          error="Something went wrong on our side. Try again in a moment."
          onSave={() => {}}
          onDiscard={() => {}}
        />
      </Example>
    </Section>
  );
}

function FormExamples() {
  const [color, setColor] = useState('#1d4ed8');
  const [date, setDate] = useState('2026-12-28');
  return (
    <Section title="Forms">
      <div className="grid gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad sm:grid-cols-2">
        <Field label="Name">
          {(control) => <Input {...control} placeholder="Your name" autoComplete="name" />}
        </Field>
        <Field label="Email" description="We send your confirmation here.">
          {(control) => <Input {...control} type="email" defaultValue="maren@example.com" />}
        </Field>
        <Field
          label="End of the break"
          error="The break ends before it starts. Pick a time after 13:30."
        >
          {(control) => <Input {...control} defaultValue="13:00" />}
        </Field>
        <Field label="Web address" description="You can change this later.">
          {(control) => <Input {...control} defaultValue="atelier-nord" disabled />}
        </Field>
        <Field label="Time zone">
          {(control) => (
            <Select
              {...control}
              defaultValue="Europe/Copenhagen"
              // Long enough for the search field.
              options={Intl.supportedValuesOf('timeZone').map((zone) => ({
                value: zone,
                label: zone,
              }))}
            />
          )}
        </Field>
        <Field label="Currency" error="Choose a currency.">
          {(control) => (
            <Select
              {...control}
              placeholder="Choose a currency"
              options={[
                { value: 'EUR', label: 'Euro' },
                { value: 'DKK', label: 'Danish krone', disabled: true },
              ]}
            />
          )}
        </Field>
        <Field label="First day">
          {(control) => (
            <DatePicker
              {...control}
              label="First day"
              today="2026-12-20"
              value={date}
              onChange={setDate}
            />
          )}
        </Field>
        <Field label="Last day" error="Choose the first day or a later one.">
          {(control) => (
            <DatePicker
              {...control}
              label="Last day"
              today="2026-12-20"
              min="2026-12-15"
              value=""
              onChange={() => {}}
            />
          )}
        </Field>
        <Field label="Customer" description="Suggests “Signe” and “Sofie” after an S.">
          {(control) => <ComboboxExample {...control} />}
        </Field>
        <Field label="Start">{(control) => <TimeInput {...control} defaultValue="09:00" />}</Field>
        <Field label="Password" description="Use 8 to 72 characters.">
          {(control) => <PasswordInput {...control} autoComplete="off" defaultValue="example" />}
        </Field>
        <Field label="Description" description="Customers see it on your booking page.">
          {(control) => <Textarea {...control} defaultValue="With a wash and blow-dry." />}
        </Field>
        <Field label="Notes" error="Use up to 500 characters.">
          {(control) => <Textarea {...control} defaultValue="Too long" />}
        </Field>
        <Field label="Message">
          {(control) => <Textarea {...control} placeholder="Nothing yet" disabled />}
        </Field>
        <CheckboxGroup
          label="Services"
          name="services"
          options={services.map(({ name }) => ({ value: name, label: name }))}
          defaultValue={services.slice(0, 1).map(({ name }) => name)}
        />
        <CheckboxGroup
          label="Who offers it"
          description="Customers can choose between them."
          name="staff"
          options={[{ value: 'maren', label: 'Maren' }]}
          error="Choose at least one person."
        />
        <Field label="Country">
          {(control) => (
            <Select
              {...control}
              defaultValue="dk"
              options={[{ value: 'dk', label: 'Denmark' }]}
              disabled
            />
          )}
        </Field>
      </div>
      <div className="grid gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad sm:grid-cols-2">
        <ImageField
          label="Logo"
          description="Nothing chosen yet."
          src={null}
          shape="square"
          onChoose={() => {}}
          onRemove={() => {}}
        />
        <ImageField
          label="Cover photo"
          description="A wide photo."
          src={photos.studio}
          shape="wide"
          onChoose={() => {}}
          onRemove={() => {}}
        />
        <ImageField
          label="Photo"
          description="While it is sent."
          src={photos.maren}
          shape="square"
          pendingLabel="Uploading…"
          onChoose={() => {}}
          onRemove={() => {}}
        />
        <ImageField
          label="Banner"
          description="After a mistake."
          src={null}
          shape="wide"
          error="This image cannot be used. Try a PNG or JPEG."
          onChoose={() => {}}
          onRemove={() => {}}
        />
        <ColorPicker
          label="Colour"
          name="color"
          options={accentPresets}
          value={color}
          onValueChange={setColor}
        />
        <ColorPicker
          label="Colour with a mistake"
          name="other-color"
          options={accentPresets.slice(0, 3)}
          value="#12"
          onValueChange={() => {}}
          error="Enter a colour code, such as #005136."
        />
      </div>
      <Example title="A card with one task">
        <AuthCard title="Sign in" description="One task in the middle of the page.">
          <Field label="Your email">{(control) => <Input {...control} type="email" />}</Field>
          <Button>Sign in</Button>
        </AuthCard>
      </Example>
      <div className={row}>
        <label className="flex items-center gap-gutter-md rounded-tile bg-surface-container-lowest p-gutter-md text-body-strong">
          Bookable online <Switch defaultChecked />
        </label>
        <label className="flex items-center gap-gutter-md rounded-tile bg-surface-container-lowest p-gutter-md text-body-strong">
          Sunday <Switch />
        </label>
        <label className="flex items-center gap-gutter-md rounded-tile bg-surface-container-lowest p-gutter-md text-body-strong">
          Not on your plan <Switch disabled />
        </label>
      </div>
    </Section>
  );
}

function FeedbackExamples() {
  const heading = useRef<HTMLParagraphElement>(null);
  const [message, setMessage] = useState('');
  return (
    <Section title="Feedback">
      <Panel
        title="Team"
        actions={
          <Button>
            <PlusIcon aria-hidden />
            Invite someone
          </Button>
        }
      >
        <ul className="flex flex-col gap-gutter-sm">
          <ListRow>
            <span className="flex-1 text-body-strong">Maren Holt</span>
            <Button variant="surface">Edit</Button>
          </ListRow>
          <ListRow error="This person is no longer on the team.">
            <span className="flex-1 text-body-strong">Signe Hald</span>
            <Button variant="surface">Change</Button>
          </ListRow>
        </ul>
      </Panel>
      <p ref={heading} tabIndex={-1} role="status" className="text-label-md">
        {message || 'Archived entries can be restored, and some also deleted.'}
      </p>
      <ArchivedList
        title="Archived staff"
        items={[
          { id: 'ida', name: 'Ida Holm', detail: 'Scalp therapist' },
          { id: 'noa', name: 'Noa', canDelete: true },
          { id: 'signe', name: 'Signe Hald', detail: 'Already booked again', canDelete: true },
        ]}
        onRestore={async (id) =>
          id === 'ida' ? 'This staff member does not exist any more.' : undefined
        }
        onDelete={async (id) =>
          id === 'signe'
            ? 'This person has appointments now, so they can only stay archived.'
            : undefined
        }
        heading={heading}
        announce={setMessage}
      />
      <div className={cn(row, 'rounded-panel bg-surface-container-lowest p-panel-pad')}>
        <Badge>
          <CheckIcon aria-hidden /> Confirmed
        </Badge>
        <Badge variant="neutral">
          <ClockIcon aria-hidden /> Open until 20:00
        </Badge>
        <Badge variant="solid">Owner</Badge>
        <Badge variant="destructive">Payment failed</Badge>
        <Avatar name="Maren Lindholm" src={photos.maren} size="lg" />
        <Avatar name="Maren Lindholm" />
        <Avatar name="Øystein" size="sm" />
      </div>
      <div className="grid gap-panel-gap rounded-panel bg-surface-container-lowest p-panel-pad sm:grid-cols-2">
        <Progress label="Architectural haircut" value={86} valueText="148 bookings" />
        <Progress label="Maren" value={91} barClassName="bg-staff-blue" />
      </div>
      <Notice
        tone="error"
        title="This time was just taken"
        action={<Button variant="surface">Pick another time</Button>}
      >
        The nearest free times are 14:30 and 16:00.
      </Notice>
      <Notice title="Nothing is booked until you confirm">You can change everything first.</Notice>
      <div className="grid gap-panel-gap lg:grid-cols-2">
        <Example title="Empty">
          <EmptyState
            icon={CalendarXIcon}
            title="No times left today"
            action={<Button variant="secondary">Pick another day</Button>}
          >
            Atelier Nord is fully booked on Tuesday 22 December.
          </EmptyState>
        </Example>
        <Example title="Loading">
          <div role="status" className="grid gap-gutter-sm">
            <span className="sr-only">Loading services</span>
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        </Example>
      </div>
    </Section>
  );
}

function OverlayExamples() {
  const [business, setBusiness] = useState('nord');
  const [isAsking, setIsAsking] = useState(false);
  const [open, setOpen] = useState<'cancel' | 'form' | 'overlaps'>();
  return (
    <Section title="Dialogs and menus">
      <div className={row}>
        <Button variant="destructive" onClick={() => setOpen('cancel')}>
          Cancel appointment
        </Button>
        <Modal open={open === 'cancel'} onOpenChange={() => setOpen(undefined)}>
          <ModalHeader
            title="Cancel this appointment?"
            description="Signe Hald gets an email and a full refund of €25. This cannot be undone."
          />
          <ModalFooter closeLabel="Keep it">
            <Button variant="destructive" onClick={() => setOpen(undefined)}>
              Cancel appointment
            </Button>
          </ModalFooter>
        </Modal>
        <Button variant="surface" onClick={() => setOpen('form')}>
          Form with a mistake
        </Button>
        <Modal open={open === 'form'} onOpenChange={() => setOpen(undefined)}>
          <ModalHeader title="Add a category" />
          <ModalForm
            state={{ error: 'Something went wrong on our side. Try again in a moment.' }}
            action={() => undefined}
            isPending={false}
            submitLabel="Add category"
            pendingLabel="Saving…"
          >
            <Field label="Name" error="Enter a name of up to 100 characters.">
              {(control) => <Input {...control} name="name" />}
            </Field>
          </ModalForm>
        </Modal>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="surface" />}>
            Atelier Nord
            <ChevronDownIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Your businesses</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={business} onValueChange={setBusiness}>
                <DropdownMenuRadioItem value="nord">Atelier Nord</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="syd">Atelier Syd</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuItem>
              <PlusIcon aria-hidden /> Add a business
            </DropdownMenuItem>
            <DropdownMenuItem disabled>
              <SettingsIcon aria-hidden /> Settings
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive">
              <LogOutIcon aria-hidden /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger render={<Button variant="surface" size="icon" aria-label="Settings" />}>
            <SettingsIcon />
          </TooltipTrigger>
          <TooltipContent>Settings</TooltipContent>
        </Tooltip>
        <Button variant="surface" onClick={() => setIsAsking(true)}>
          Ask first, then fail
        </Button>
        <Button variant="surface" onClick={() => setOpen('overlaps')}>
          Appointments outside
        </Button>
        <OverlapDialog
          overlaps={open === 'overlaps' ? overlaps : undefined}
          isSaving={false}
          onAnswer={() => setOpen(undefined)}
        />
        <ConfirmDialog
          open={isAsking}
          onOpenChange={setIsAsking}
          title="Leave Atelier Nord?"
          confirmLabel="Leave"
          pendingLabel="Leaving…"
          cancelLabel="Stay"
          onConfirm={async () => 'A business needs an owner. Make someone else an owner first.'}
        >
          You lose access at once.
        </ConfirmDialog>
      </div>
      <div className="max-w-md rounded-panel bg-surface-container-lowest p-panel-pad">
        <CopyField
          label="Invitation link"
          value="https://bookly.example/invite/example"
          copyLabel="Copy link"
        />
      </div>
    </Section>
  );
}

function CalendarExamples() {
  const [selected, setSelected] = useState(['m2']);
  const day = { dayStart: 480, dayEnd: 1200, locale: 'en-GB', selectedIds: selected };
  return (
    <Section title="Calendar">
      <CalendarGrid
        label="Tuesday 22 December"
        columns={staff}
        now={680}
        onSelect={setSelected}
        {...day}
      />
      <Example title="More staff than colours, long names, short and overlapping appointments">
        <CalendarGrid
          label="Busy day"
          columns={busyStaff}
          onSelect={setSelected}
          {...day}
          className="max-h-[720px]"
        />
      </Example>
      <Example title="A week of one person, with buffers before, a holiday and time off">
        <CalendarGrid
          label="21 – 27 December"
          columns={week}
          now={680}
          startAt={680}
          onSelect={setSelected}
          {...day}
          className="max-h-[720px]"
        />
      </Example>
      <Example title="The selected appointment">
        <div className="grid items-start gap-gutter-lg sm:grid-cols-2 xl:grid-cols-4">
          {details.map((appointment) => (
            <Panel
              key={appointment.id}
              title={`Appointment: ${appointment.status}`}
              showTitle={false}
            >
              <AppointmentDetails
                appointment={appointment}
                statusLabel={appointment.status === 'held' ? 'Held, 8 min' : undefined}
              />
            </Panel>
          ))}
        </div>
      </Example>
    </Section>
  );
}
