---
name: "Bookly Blocks"
description: "A light-only, tactile mobile design system for appointment booking across salons, clinics, and tutors where every appointment is a solid, distinct block."
---

# Bookly Blocks

## Overview

Bookly Blocks is a light-only design system built for appointment booking apps used by salons, clinics, and independent tutors. Every booking, time slot, and service is treated as a solid, tactile block—easy to scan at a glance and satisfying to tap.

The interface feels like a modern, friendly mobile app rather than a printed timetable, newspaper, or editorial site. Surfaces are separated by tone and generous breathing room rather than hairline rules, typography stays crisp and uniform in a single humanist sans-serif, and staff schedules are distinguished by clear, accessible block colors.

## Colors

The palette is strictly light-mode. It centers on one replaceable brand accent (`primary`, defaulting to a confident Deep Jade `#005136`) and pure neutral greys with zero blue tint, while reserving blue and violet hues exclusively for the five-person staff calendar palette.

- **Brand accent (`primary`, `primary-container`):** The single customizable business accent (`#005136` Deep Jade) used for large filled blocks, 52px primary buttons, selected tiles, and active booking states.
- **Staff block palette (`staff-blue`, `staff-violet`, `staff-berry`, `staff-orange`, `staff-gold`):** Five distinct, high-contrast colors spread across the color wheel—clearly separated from both the Deep Jade accent and error red—with unmistakably distinct solid fills and light container tints (`*-container`). Blue and violet hues are allowed here only for staff differentiation.
- **Pure neutrals (`surface`, `surface-container-*`, `on-surface`):** Truly neutral greys with no blue tint, stepping cleanly from `#FFFFFF` (tiles and panels) to `#F5F3F3` (recessed areas) and `#EFEDED` (page canvas) so areas separate by tone without borders.
- **Contrast:** Every `on-*` foreground token meets WCAG AA (at least 4.5:1 for text and 3:1 for interactive shapes) against its paired surface.

```yaml
colors:
  primary: "#005136"
  on-primary: "#FFFFFF"
  primary-container: "#0D6B4A"
  on-primary-container: "#FFFFFF"
  primary-tint: "#E8FFEF"
  on-primary-tint: "#002114"
  primary-strong: "#005136" # the accent as text, icons and focus rings on light surfaces
  secondary: "#5E5E5E"
  on-secondary: "#FFFFFF"
  secondary-container: "#E4E2E2"
  on-secondary-container: "#1B1C1C"
  error: "#BB161D"
  on-error: "#FFFFFF"
  error-container: "#FFDAD6"
  on-error-container: "#410003"
  background: "#EFEDED"
  on-background: "#1B1C1C"
  surface: "#FBF9F9"
  surface-dim: "#DBDAD9"
  surface-bright: "#FFFFFF"
  surface-container-lowest: "#FFFFFF"
  surface-container-low: "#F5F3F3"
  surface-container: "#EFEDED"
  surface-container-high: "#E9E8E7"
  surface-container-highest: "#E3E2E2"
  surface-hover: "#DEDCDC" # under the pointer, on white and on the page
  on-surface: "#1B1C1C"
  on-surface-variant: "#464747"
  outline: "#5E5E5E"
  outline-variant: "#C7C6C6"
  inverse-surface: "#303031"
  inverse-on-surface: "#F2F0F0"
  staff-blue: "#2151DA"
  on-staff-blue: "#FFFFFF"
  staff-blue-container: "#D6E4FF"
  on-staff-blue-container: "#001551"
  staff-violet: "#7331DF"
  on-staff-violet: "#FFFFFF"
  staff-violet-container: "#EBDDFF"
  on-staff-violet-container: "#250059"
  staff-berry: "#B81059"
  on-staff-berry: "#FFFFFF"
  staff-berry-container: "#FFD6E7"
  on-staff-berry-container: "#3F0019"
  staff-orange: "#AC3400"
  on-staff-orange: "#FFFFFF"
  staff-orange-container: "#FFE2CC"
  on-staff-orange-container: "#390C00"
  staff-gold: "#755B00"
  on-staff-gold: "#FFFFFF"
  staff-gold-container: "#FFF0B3"
  on-staff-gold-container: "#261E00"
```

## Typography

**Hanken Grotesk** is the sole typeface across the entire system—no monospace, no serif, and no letter-spaced uppercase labels.

- **Headings:** Bold (`700`) with tight negative tracking (`-0.02em` / `-0.5px`) for compact, confident hierarchy.
- **Body & minimum size:** Standard body copy is `16px` (`body-md`), and the smallest text anywhere in the UI is `14px` (`label-md` / `body-sm`). Never drop below `14px`.
- **Tabular numerals:** Times, durations, dates, and prices always use `tabular-nums` (`fontFeature: '"tnum" 1'`) so columns of time tiles and booking totals align cleanly.
- **Casing:** Sentence case everywhere—headings, buttons, chips, day labels, and status tags.

```yaml
typography:
  display-lg:
    fontFamily: "Hanken Grotesk"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Hanken Grotesk"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Hanken Grotesk"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Hanken Grotesk"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: -0.3px
  title-md:
    fontFamily: "Hanken Grotesk"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.2px
    fontFeature: '"tnum" 1'
  body-md:
    fontFamily: "Hanken Grotesk"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
    fontFeature: '"tnum" 1'
  body-strong:
    fontFamily: "Hanken Grotesk"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
    fontFeature: '"tnum" 1'
  label-lg:
    fontFamily: "Hanken Grotesk"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
    fontFeature: '"tnum" 1'
  label-md:
    fontFamily: "Hanken Grotesk"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
    fontFeature: '"tnum" 1'
```

## Layout & Spacing

Bookly Blocks is mobile-first (`390px` base viewport with `20px` outer page margins) and scales up to tablet and desktop. On desktop, the booking page is centered inside a `1200px` max-width container (`booking-max`) with a sticky booking summary panel on the right, while the multi-staff calendar uses the full viewport width.

- **4px / 8px base rhythm:** Internal component padding uses `12px`–`16px` (`gutter-sm`, `gutter-md`), while gaps between panels and page sections use `20px`–`32px` (`panel-gap`, `section`).
- **Touch targets:** All primary buttons and interactive tiles maintain a `52px` (`control-height`) minimum height for comfortable thumb tapping.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  panel-pad: 20px
  panel-gap: 24px
  section: 32px
  page-margin: 20px
  control-height: 52px
  booking-max: 1200px
```

## Elevation & Depth

Areas are separated by **space and surface tone**, never by horizontal rules, table gridlines, or 1px card dividers.

- **Tonal layering:** The page canvas sits on `surface-container` (`#EFEDED`), recessed areas inside white panels sit on `surface-container-low` (`#F5F3F3`), and tiles, active panels or summary cards sit on `surface-container-lowest` (`#FFFFFF`).
- **No table rules:** Booking summaries and lists never use dividing lines between rows or columns. The one exception is the calendar, which has very light hour lines (`surface-container-high`) so that start times are easy to read; solid appointment blocks and `8px`–`12px` gaps define structure.
- **Hover:** White tiles, neutral buttons and menu items turn `surface-hover` (`#DEDCDC`), which is darker than the canvas, so it never merges with it. No borders, no accent colour. Mint and red buttons get slightly darker. Touchscreens show no hover.
- **On the canvas, things are white:** Buttons and panels that sit directly on the canvas are `surface-container-lowest`. The light greys are only for buttons and recessed areas inside white panels.
- **Not available:** The fill is `surface-container`, the colour of the canvas, with faded text. On the canvas such a tile has no visible fill, so it cannot be mistaken for a hovered one.
- **Single soft shadow:** Only floating bottom action bars and modal dialogs use elevation—one soft, diffused neutral shadow (`0 10px 28px -6px rgba(27, 28, 28, 0.14)`). Tiles, buttons, and inline panels remain flat.

## Shapes

Corners are generous and consistent across two tiers so every element feels tactile and approachable:

- **Tiles & buttons (`14px`):** Service tiles, time tiles, day pills, text inputs, and `52px`-tall buttons all share a `14px` corner radius.
- **Panels & blocks (`20px`):** Booking summary panels, staff calendar sheets, and floating bars use a `20px` corner radius.
- **Avatars & badges (`9999px`):** Staff avatar circles and status pills are fully round.

```yaml
rounded:
  DEFAULT: 14px
  tile: 14px
  button: 14px
  panel: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, tactile, and restrained. Nothing loops, and animations use `transform`, `opacity`, and `background-color` only, respecting `prefers-reduced-motion`.

- **Tile selection (`150ms`):** When a user taps a time tile, service tile, or day selector, the selected fill transitions in `150ms` with a snappy deceleration curve.
- **Button press (`100ms`):** Buttons scale subtly on active press (`0.98`) in `100ms` for physical feedback.
- **Floating surfaces (`220ms` enter / `150ms` exit):** Floating summary bars and confirmation dialogs enter with a smooth deceleration and exit briskly.

```yaml
motion:
  tile-select:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  button-press:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  panel-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  panel-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, direct, and practical—like a helpful receptionist who respects your time.
- **Sentence case everywhere:** Headings, buttons, day chips, and service tags use sentence case ("Book appointment", "Haircut & blow-dry", "No times left today"). Never use all-caps labels or title-cased buttons.
- **Terminology:** Always say **appointment** (not "reservation" or "session"), **staff** (not "providers" or "specialists" generically), and **time** (not "slot").
- **Action labels:** Buttons use clear verb-first phrases naming the outcome ("Confirm appointment", "Pick another day", "Send message").
- **Numbers & times:** Format times and prices with tabular numerals for the business locale and currency (`13:15`, `45 min`, `€85`).

## Components

Build these from the reference screens in `screens/`:

| Component | Best reference |
| --- | --- |
| Button | `booking-desktop`, `calendar-desktop` |
| Service tile, staff option, day selector, time tile | `booking-mobile`, `booking-desktop` |
| Booking summary | `booking-desktop` |
| Appointment block, navigation, side panel | `calendar-desktop` |
| Text and time inputs, switch, error state, save bar | `schedule-desktop` |
| Figure tile, bar chart, progress bar | `analytics-desktop` |
| Message bubble, confirmation card | `chat-mobile` |

States that the screens do not show are listed in `IMPLEMENTATION-NOTES.md`. Tokens are ready to use in `tokens.css`.
