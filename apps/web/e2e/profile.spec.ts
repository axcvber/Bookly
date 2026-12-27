import { deflateSync, crc32 } from 'node:zlib';
import type { Page } from '@playwright/test';
import { expect, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const profile = (page: Page) => page.getByRole('region', { name: 'Business profile' });
const preview = (page: Page) => page.getByRole('group', { name: 'Preview' });

async function openProfile(page: Page, accounts: Accounts) {
  const owner = await accounts.createUser();
  const business = await accounts.createBusiness(owner, 'Atelier Nord');
  await page.goto('/login?next=/app/settings');
  await signIn(page, owner);
  await expect(profile(page)).toBeVisible();
  // Until React is ready, the form is sent without questions.
  await page.waitForLoadState('networkidle');
  return { owner, ...business };
}

/** A photo-sized PNG with noise, so that it does not become tiny. */
function photo(width: number, height: number): Buffer {
  const part = (name: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = width * 3 + 1;
  const pixels = Buffer.alloc(row * height);
  for (let i = 0; i < pixels.length; i++) if (i % row) pixels[i] = (i * 2654435761) >>> 24;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    part('IHDR', header),
    part('IDAT', deflateSync(pixels, { level: 1 })),
    part('IEND', Buffer.alloc(0)),
  ]);
}

const file = (name: string, buffer: Buffer, mimeType = 'image/png') => ({ name, mimeType, buffer });
const imageInput = (page: Page, kind: string) => page.getByLabel(`File for the ${kind}`);

test('images are made smaller, shown, replaced and removed', async ({ page, accounts }) => {
  await openProfile(page, accounts);
  await field(page, 'Address').fill('Typed, but not saved');
  await imageInput(page, 'logo').setInputFiles(file('logo.png', photo(900, 600)));
  const logo = page.getByRole('img', { name: 'Your logo' });
  await expect(logo).toBeVisible();
  const size = () => logo.evaluate((image: HTMLImageElement) => image.naturalWidth);
  await expect.poll(size).toBe(512);
  const first = await logo.getAttribute('src');
  await expect(preview(page).locator(`img[src="${first}"]`)).toBeVisible();
  await expect(page.getByRole('banner').locator(`img[src="${first}"]`).first()).toBeAttached();

  await imageInput(page, 'cover photo').setInputFiles(file('cover.png', photo(2400, 900)));
  await expect(page.getByRole('img', { name: 'Your cover photo' })).toBeVisible();

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="9" height="9"/></svg>';
  await imageInput(page, 'logo').setInputFiles(file('logo.svg', Buffer.from(svg), 'image/svg+xml'));
  await expect(logo).not.toHaveAttribute('src', first ?? '');
  await expect(logo).toHaveAttribute('src', /\.png$/);

  await imageInput(page, 'logo').setInputFiles(file('x.png', Buffer.from('not an image')));
  await expect(page.getByText('This file cannot be opened as an image.')).toBeVisible();
  await expect(logo).toBeVisible();

  await page.getByRole('button', { name: 'Remove logo' }).click();
  await expect(logo).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Choose logo' })).toBeFocused();
  await expect(field(page, 'Address')).toHaveValue('Typed, but not saved');
  await page.getByRole('button', { name: 'Remove cover photo' }).click();
  await expect(page.getByRole('img', { name: 'Your cover photo' })).toHaveCount(0);
});
