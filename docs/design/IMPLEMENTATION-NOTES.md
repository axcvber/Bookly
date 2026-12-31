# Design implementation notes

Behaviour and corrections that the mocks do not show. Where a mock and this file disagree, follow this file.

## All screens

- Selected items use the solid accent. All text and icons inside them, including secondary text, use the light on-accent colour with WCAG AA contrast.
- Selected and unselected tiles are the same size.
- Minimum text size is 14px. Times and prices use tabular numerals.
- Status is never shown by colour alone.
- Staff colours appear only in the dashboard, never on customer pages. They repeat when there are more staff than colours.
- Every screen needs loading, empty, error, disabled and focus states.
- Icons are Lucide. The Material Symbols in the mocks show the meaning, not the exact drawing.
- A business accent goes through `accentTokens()`, which keeps every pair readable. Use `primary-strong` for accent-coloured text, icons and focus rings on light surfaces.
- Lists to choose from are our own `Select`, not the one of the browser. With more than 20 entries they have a search field.
- For people with the role Staff, the menu says "Schedule" instead of "Staff", because they only find their own schedule there.
- The pages of the settings are tabs next to the heading.
- A modal on top of another one dims the one below.
- Nothing loops, so there are no spinners: a busy button says what it does, for example "Saving…".
- Dates and times follow the business locale and time zone.

## Booking page

- Mobile: while the summary is off screen, show a floating bottom bar with the chosen time, price and "Continue". Hide it when the full summary is visible.
- Time tiles are more compact than in the mock: 52px high, three in a row on phones and five from 640px, because a day can have more than 20 times. While other times load, the last ones stay in place, faded, so that nothing jumps.
- Day selector: add previous and next week buttons and a "Pick a date" option.
- Price lines: labels on the left, amounts aligned right.
- "Continue" leads to name and email. The slot is held after that, with a visible countdown while the customer pays.
- If the slot is taken, say so and show the nearest free times.
- "Open until 20:00" from the mock is left out: a business has no opening hours, only its staff do.
- Times are always those of the business. A line says so when the visitor's clock differs.
- Categories are headings between the service tiles, and a tile also shows the description.
- After too many attempts, the form says roughly how long to wait and keeps what was typed.
- The confirmation names the address that the email goes to, and still shows the manage link in case it does not arrive.
- Show "Book by chat" and deposits only when the business's plan includes them. Show the "Powered by Bookly" badge on the Free plan.

## Paying

There is no mock for this page. It uses the parts of the booking page.

- The summary splits the price into "Pay now" and "At your appointment", from the moment a service is chosen.
- The card fields are on a page of Stripe, so they get our colours and radii but not our font. While they load, grey blocks in their shape keep the place.
- "Confirming your payment…" stays until our server has heard from Stripe. After two minutes it says that an email will come and that the page can be closed.
- What Stripe says about a card is shown as it is. Its fields mark their own mistakes, so we do not repeat those.

## Guided setup

There is no mock for these pages. They use the forms and lists of the dashboard, without its menu.

- Each step says its number, asks only for what a first booking needs, and says where the rest is. "Finish later" leads to the calendar.
- "Continue" is disabled with a reason next to it until the step has what it needs. Opening a later step too early leads to the first one that is missing.
- Until the page is published, the calendar page starts with a list of what is done.
- The preview is the real booking page with a note on top. Its last button is disabled.

## Manage booking

There is no mock for this page. It uses the parts of the booking page.

- The summary has "Cancel appointment" and "Move appointment". What is no longer possible has no button, and the text says why and how to reach the business.
- Moving opens in the week of the appointment with its current person chosen. The summary shows the new time, and the old one below it. On phones "Continue" of the floating bar only goes to the summary, so that people see both times first.
- After cancelling there is no price, only "Book again".

## Calendar

- Position and size blocks from real start and end times. They end 4px early, so that two in a row do not look like one.
- Blocks of 45 minutes or less show only the time and customer name. Text is never cut off. The exceptions are blocks of 30 minutes or less, where a long name ends with "…", and blocks under 30 minutes, which show only the name.
- When a longer block is full, the service is left out first. Status text comes before it. Screen readers always get everything.
- Confirmed: single check icon. Completed: double check icon, with the block slightly faded.
- Cancelled, while its time is free: a grey block on the right with 75% of the column width, as in the mock, with the time, the name struck through and "Cancelled". A long name ends with "…".
- Cancelled, when a new appointment, its buffer or time off needs the same time: a narrow strip on the right edge (about 20% of the width), icon only, with details on click. The new appointment uses the remaining width.
- Cancelled appointments that overlap each other are shown as one, with their number.
- Icon-only statuses need a tooltip and a screen reader label.
- The current-time line runs in front of all blocks.
- "Mark no-show" is available only after the start time, with the reason below it until then. A no-show has "Undo no-show" instead.
- A no-show looks as usual while its time is free. When another appointment needs it, it becomes a narrow strip like a cancelled one, with its own icon.
- "New appointment" and "Reschedule" open a form with free times as tiles and a field for any other time. It starts with the day and person that are shown. Outside the working time it asks "Book anyway?".
- The customer field suggests saved customers by name, phone or email. Choosing one replaces the fields for phone and email.
- A button of the side panel that is not possible any more is not there.
- The side panel opens only when an appointment is selected.
- With more than five staff, keep a minimum column width and scroll sideways. The time column and staff names stay fixed.
- On mobile, show one staff member at a time with a switcher.
- The week view, which has no mock, shows one person with a column for each day, all in the colour of that person. Today's heading has the accent colour, and only that column has the current-time line. On phones the week scrolls sideways and opens at today.
- A buffer before an appointment looks like the one after it.
- The hours go from the first start to the last end of work, and further when an appointment is outside them. The grid opens an hour before now, or before the first appointment on other days.
- An appointment that crosses midnight is on both days, with its real times.
- Below 1024px the side panel is a modal. Several cancelled appointments that are shown as one open together.
- The view, date and person are in the address, so reload, Back and links work. Today is left out.
- It updates by itself when an appointment or time off changes. What is open or typed stays. There is no sign of whether it is connected.

## Customers

There is no mock for these pages. They use the lists and panels of the dashboard.

- The list is sorted by name, 50 at a time with "Show more". The search is not in the address, because it can be a name or phone number.
- Each entry shows the next appointment, or else the last one that took place. No-shows appear only if there are any.
- The page of a customer has the contact details and numbers, notes, what is upcoming, what is past or cancelled, and "Customer's data" with export and erase. Each appointment links to its day in the calendar.
- The side panel of the calendar has "See customer" for owners and admins, but not for someone who was erased.
- While something is booked, "Erase customer" lists it instead of asking. The question before erasing says what stays.

## Emails and reminders

- Settings has "Reminders", with up to three times. No reminder at all is possible. The limit per plan comes with step 5.7.
- "Emails not sent" is the first section of Settings, only when there are any. Each entry says who did not get what, why, and the phone number to call. After the last one it stays until the page loads again, so that the focus has a place.
- Owners and admins see above the calendar how many could not be sent, with a link there.

## Emails themselves

- In `packages/emails`, as tables with inline styles, because mail programs know little else. The colours are copied from `tokens.css`. The same shape as the sign-in emails: grey page, white panel, one button.
- `pnpm emails:preview` sends every email in every variant to Mailpit.
- Inviting someone sends the email and still shows the link once. "Send again" replaces the link.
- The question before cancelling says whether the customer gets an email.

## Schedule editor

- Breaks have editable start and end fields, plus "Add break" and remove. They are behind a button with their number, such as "Breaks 2", and open below it, under the hours of the day. A break with a mistake opens the list by itself.
- The bars have an hour scale above them, and each block says how long it is. This replaces the thin bars of the mock.
- The page behind the save bar is dimmed, so that it is not missed.
- Save is disabled while any error exists. The save bar sticks to the bottom of the window.
- If new hours or time off leave existing appointments outside, list them before saving, with "Go back" and "Save anyway". Going back keeps what was typed. Never cancel them automatically.
- Add a link back to the staff list.

## Analytics

- "Last month" means the previous calendar month. Always show the exact date range used.
- List staff in calendar order, not by score.
- Show changes in rates as percentage points, for example "-1.1 pp".
- Chart values, axis and labels come from the same data. The mock's peak of 18 does not match its bars.
- CSV export and the insights chat appear only on the Business plan.

## AI chat

- Header label: "AI booking assistant".
- After "Confirm and pay deposit", collect name and email, then hold the slot and take payment.
- Once a time is chosen, earlier time tiles become inactive.
- The confirmation card is built from database values, never from model text.
