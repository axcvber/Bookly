import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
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

test.describe('accessibility', () => {
  for (const accent of ['Deep Jade', 'Yellow']) {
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
});

test.describe('calendar', () => {
  test('never hides or halves a customer name', async ({ page }) => {
    const calendar = page.getByRole('region', { name: 'Busy day' });
    for (const name of ['Bo Dam', 'Alexandra Konstantinopoulou', 'Ella Skov', 'Sofie Dalgaard']) {
      const blocks = await calendar.getByRole('button', { name }).all();
      expect(blocks.length, name).toBeGreaterThan(0);
      for (const block of blocks) {
        const outer = await block.boundingBox();
        const inner = await block.getByText(name, { exact: true }).boundingBox();
        if (!outer || !inner) throw new Error(`${name} is not visible`);
        // What has no room is still there, but beside the block.
        expect(inner.x + inner.width, name).toBeLessThanOrEqual(outer.x + outer.width);
        expect(inner.y, name).toBeGreaterThanOrEqual(outer.y);
        expect(inner.y + inner.height, name).toBeLessThanOrEqual(outer.y + outer.height);
      }
    }
  });
});
