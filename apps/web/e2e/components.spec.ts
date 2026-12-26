import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './accounts';

const path = '/dev/components';

test.beforeEach(async ({ page }) => {
  await page.goto(path);
  // Until React is ready, clicks do nothing.
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
});

const violations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).exclude('nextjs-portal').analyze();
  return violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(' ')).join(' | ')}`,
  );
};

const tile = (page: Page, name: string | RegExp) =>
  page.locator('label').filter({ has: page.getByRole('radio', { name }) });

const outline = (locator: Locator) =>
  locator.evaluate((element) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(element);
    return outlineStyle === 'none' ? 0 : parseFloat(outlineWidth);
  });

test.describe('accessibility', () => {
  for (const accent of ['Deep Jade', 'Yellow', 'Rose', 'Blue']) {
    test(`axe finds nothing with the accent ${accent}`, async ({ page }) => {
      // Otherwise axe can measure a colour in the middle of its transition.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // The one at the top, for the whole page. The colour picker has its own.
      const choice = page.getByRole('radiogroup', { name: 'Accent colour' });
      await choice.locator('label').filter({ hasText: accent }).click();
      await expect(choice.getByRole('radio', { name: accent })).toBeChecked();
      expect(await violations(page)).toEqual([]);
    });
  }

  test('every control shows where the keyboard focus is', async ({ page }) => {
    await page.locator('body').press('Tab');
    const seen = new Set<string>();
    const invisible: string[] = [];
    for (let step = 0; step < 170; step++) {
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body || element.closest('nextjs-portal')) return null;
        // A tile shows the focus of the hidden input inside it.
        const target = element.matches('input[type=radio], input[type=checkbox]')
          ? element.closest('label')
          : element;
        const style = getComputedStyle(target ?? element);
        const name = element.getAttribute('aria-label') ?? target?.textContent ?? element.id;
        return {
          name: `${element.tagName} ${name}`.slice(0, 60),
          isVisible: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
        };
      });
      if (focused) {
        seen.add(focused.name);
        if (!focused.isVisible) invisible.push(focused.name);
      }
      await page.keyboard.press('Tab');
    }
    expect(seen.size).toBeGreaterThan(40);
    expect(invisible).toEqual([]);
  });

  test('reduced motion switches animations off', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const duration = await tile(page, /^Scalp therapy/).evaluate(
      (element) => getComputedStyle(element).transitionDuration,
    );
    expect(parseFloat(duration)).toBeLessThan(0.001);
  });
});

test.describe('tiles', () => {
  test('are chosen with the arrow keys, and skip what is not available', async ({ page }) => {
    const day = (name: string) => page.getByRole('radio', { name });
    await day('Saturday 26 December').focus();
    await page.keyboard.press('Space');
    await expect(day('Saturday 26 December')).toBeChecked();
    // Sunday and Monday are closed, so it continues with Tuesday.
    await page.keyboard.press('ArrowRight');
    await expect(day('Tuesday 22 December')).toBeChecked();
    await expect(day('Tuesday 22 December')).toBeFocused();
    expect(await outline(tile(page, 'Tuesday 22 December'))).toBeGreaterThanOrEqual(2);
  });

  test('change colour on hover, but never move', async ({ page, hasTouch }) => {
    const look = (locator: Locator) =>
      locator.evaluate(async (element) => {
        // Otherwise it can read a colour in the middle of its transition.
        await Promise.all(element.getAnimations().map((animation) => animation.finished));
        const { width, height } = element.getBoundingClientRect();
        return { color: getComputedStyle(element).backgroundColor, size: [width, height] };
      });
    const cases = [
      [tile(page, /^Scalp therapy/), true],
      [tile(page, 'Yellow'), true],
      [page.getByRole('button', { name: 'Discard' }).first(), true],
      [tile(page, /^Architectural haircut\s*45 min/), false],
      [tile(page, /^Not available/), false],
    ] as const;
    for (const [target, changes] of cases) {
      const before = await look(target);
      await target.hover();
      const after = await look(target);
      expect(after.size).toEqual(before.size);
      // A touchscreen has no hover.
      expect(after.color !== before.color, String(target)).toBe(changes && !hasTouch);
    }
  });

  test('keep their size when selected', async ({ page }) => {
    for (const name of [/^Scalp therapy/, 'Soren', 'Wednesday 23 December', '14:30']) {
      const target = tile(page, name).first();
      const size = async () => {
        const box = await target.boundingBox();
        return { width: box?.width, height: box?.height };
      };
      const before = await size();
      await target.click();
      await expect(target.getByRole('radio')).toBeChecked();
      expect(await size(), String(name)).toEqual(before);
    }
  });
});

test.describe('layout', () => {
  test('fits the screen and has no small text', async ({ page }) => {
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    const small = await page.evaluate(() =>
      [...document.querySelectorAll('main *')]
        .filter((element) =>
          [...element.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()),
        )
        .filter((element) => parseFloat(getComputedStyle(element).fontSize) < 14)
        .map((element) => element.textContent),
    );
    expect(small).toEqual([]);
  });

  test('main controls are easy to tap', async ({ page }) => {
    for (const name of ['Continue', 'Save', 'Previous day']) {
      const box = await page.getByRole('button', { name, exact: true }).first().boundingBox();
      expect(box?.height, name).toBe(52);
    }
  });
});

test('a busy button ignores clicks and keeps the focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  const busy = page.getByRole('button', { name: 'Saving…' });
  await expect(busy).toHaveAttribute('aria-busy', 'true');
  await expect(busy).toBeFocused();
});

test('a wrong field is described to screen readers', async ({ page }) => {
  const field = page.getByLabel('End of the break');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toHaveAccessibleDescription(/Pick a time after 13:30/);
  expect(await outline(field)).toBeGreaterThanOrEqual(2);
});

test('a day explains its mistake, and is right again once it is fixed', async ({ page }) => {
  const row = page.getByRole('listitem').filter({ hasText: 'Wednesday' });
  const end = row.getByLabel('Break 1 on Wednesday, end');
  await expect(end).toHaveAttribute('aria-invalid', 'true');
  await expect(end).toHaveAccessibleDescription(
    'Break ends before it starts. Set an end time after 13:30.',
  );
  await end.fill('14:00');
  await expect(end).not.toHaveAttribute('aria-invalid');
  await expect(row.getByRole('alert')).toHaveCount(0);

  await row.getByRole('button', { name: 'Add break on Wednesday' }).click();
  await expect(row.getByLabel('Break 2 on Wednesday, start')).toBeFocused();
  await expect(row.getByRole('alert')).toHaveCount(0);
  await row.getByRole('button', { name: 'Remove break 1 on Wednesday' }).click();
  const toggle = row.getByRole('button', { name: 'Breaks 1 on Wednesday' });
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(row.getByRole('listitem')).toHaveCount(1);
  await toggle.click();
  await expect(row.getByRole('listitem')).toHaveCount(0);
  await toggle.click();
  await row.getByRole('button', { name: 'Remove break 1 on Wednesday' }).click();
  await expect(row.getByRole('button', { name: 'Add break on Wednesday' })).toBeFocused();
});

test('a dialog keeps the focus inside and gives it back', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Cancel appointment' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Cancel this appointment?' });
  await expect(dialog).toBeVisible();
  // Wait until it has faded in, because axe measures the real colours.
  await expect(dialog).toHaveCSS('opacity', '1');
  expect(await violations(page)).toEqual([]);
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('an archived entry is deleted only after a question', async ({ page }) => {
  await page.getByText('Archived staff (3)').click();
  await expect(page.getByRole('button', { name: 'Restore Ida Holm' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete Ida Holm permanently' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete Signe Hald permanently' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Signe Hald permanently?' });
  await expect(dialog).toHaveCSS('opacity', '1');
  expect(await violations(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toContainText('This person has appointments now');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Delete Noa permanently' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Noa is deleted')).toBeFocused();
});

test('a form in a dialog shows its mistakes and can be closed', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Form with a mistake' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Add a category' });
  await expect(dialog).toHaveCSS('opacity', '1');
  await expect(dialog.getByLabel('Name')).toHaveAccessibleDescription(/Enter a name/);
  await expect(dialog).toContainText('Something went wrong on our side.');
  expect(await violations(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('the menu works with the keyboard', async ({ page }) => {
  const trigger = page.getByRole('button', { name: 'Atelier Nord' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const other = page.getByRole('menuitemradio', { name: 'Atelier Syd' });
  await expect(page.getByRole('menuitemradio', { name: 'Atelier Nord' })).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(other).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(other).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test.describe('calendar', () => {
  test('says everything about an appointment, also when only an icon fits', async ({ page }) => {
    const calendar = page.getByRole('region', { name: 'Tuesday 22 December' });
    for (const name of [
      /^09:00–10:00\s+Astrid Lindqvist\s+Architectural haircut\s+Completed$/,
      /^10:30–11:30\s+Freja Holm\s+Held, 8 min\s+Balayage & gloss$/,
      /^09:00–10:00\s+Mikkel Vestergaard\s+No-show\s+Scalp therapy$/,
      /^10:30–11:15\s+Sofie Dalgaard\s+Scissor cut\s+Completed$/,
      /^09:30–10:15\s+Kasper Møller\s+Cancelled\s+Scissor cut$/,
    ]) {
      await expect(calendar.getByRole('button', { name })).toBeVisible();
    }
    const held = calendar.getByRole('button', { name: /Freja Holm/ });
    await held.click();
    await expect(held).toHaveAttribute('aria-pressed', 'true');
  });

  test('writes out a cancelled appointment only while its time is free', async ({ page }) => {
    const calendar = page.getByRole('region', { name: 'Busy day' });
    const free = calendar.getByRole('button', { name: /^09:30–10:15\s+Kasper/ });
    await expect(free.getByText('Kasper Møller')).toBeVisible();
    await expect(free.getByText('Cancelled')).toBeVisible();

    const strip = calendar.getByRole('button', { name: /^2 cancelled: 09:30–10:30, Liva/ });
    await expect(strip).toHaveText('2');
    const [old, current] = await Promise.all([
      strip.boundingBox(),
      calendar.getByRole('button', { name: /Ella Skov/ }).boundingBox(),
    ]);
    expect((current?.x ?? 0) + (current?.width ?? 0)).toBeLessThanOrEqual(old?.x ?? 0);
  });

  test('sizes blocks by their real length', async ({ page }) => {
    const calendar = page.getByRole('region', { name: 'Tuesday 22 December' });
    const [hour, short] = await Promise.all(
      [/Emil Krogh/, /Signe Hald/].map((name) =>
        calendar.getByRole('button', { name }).boundingBox(),
      ),
    );
    expect(hour?.height).toBe(120);
    expect(short?.height).toBe(90);
    expect(hour?.y).toBe(short?.y);
  });

  test('draws the current time in front of the appointments', async ({ page }) => {
    const isInFront = await page
      .getByTestId('now-line')
      .nth(2)
      .evaluate((line: HTMLElement) => {
        line.style.pointerEvents = 'auto';
        line.scrollIntoView({ block: 'center', inline: 'center' });
        const box = line.getBoundingClientRect();
        return document.elementFromPoint(box.x + box.width / 2, box.y + 1) === line;
      });
    expect(isInFront).toBe(true);
  });

  test('keeps names and times in view while scrolling', async ({ page }) => {
    const calendar = page.getByRole('region', { name: 'Busy day' });
    const name = calendar.getByRole('heading', { name: 'Maren' });
    const time = calendar.getByText('16:00', { exact: true });
    const nameTop = (await name.boundingBox())?.y;
    const timeLeft = (await time.boundingBox())?.x;
    await calendar.evaluate((element) => element.scrollTo(400, 400));
    const box = await calendar.boundingBox();
    expect((await name.boundingBox())?.y).toBeCloseTo(nameTop ?? 0, 0);
    expect((await time.boundingBox())?.x).toBeCloseTo(timeLeft ?? 0, 0);
    expect((await time.boundingBox())?.x).toBeGreaterThanOrEqual(box?.x ?? 0);
  });

  test('never hides or halves a customer name', async ({ page }) => {
    const calendar = page.getByRole('region', { name: 'Busy day' });
    for (const name of ['Bo Dam', 'Alexandra Konstantinopoulou', 'Ella Skov', 'Sofie Dalgaard']) {
      const blocks = await calendar.getByRole('button', { name }).all();
      expect(blocks.length, name).toBeGreaterThan(0);
      for (const block of blocks) {
        const outer = await block.boundingBox();
        const inner = await block.getByText(name, { exact: true }).boundingBox();
        if (!outer || !inner) throw new Error(`${name} is not visible`);
        expect(inner.x, name).toBeLessThan(outer.x + outer.width);
        expect(inner.y, name).toBeGreaterThanOrEqual(outer.y);
        expect(inner.y + inner.height, name).toBeLessThanOrEqual(outer.y + outer.height);
      }
    }
  });
});

test('asks no other site for anything', async ({ page, baseURL }) => {
  const others: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL ?? '') && !request.url().startsWith('data:')) {
      others.push(request.url());
    }
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(others).toEqual([]);
});
