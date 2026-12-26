import { deflateSync, crc32 } from 'node:zlib';
import type { Page } from '@playwright/test';
import { clickUntil, expect, expectAccessible, field, signIn, test } from './accounts';

type Accounts = Parameters<Parameters<typeof test>[2]>[0]['accounts'];

const profile = (page: Page) => page.getByRole('region', { name: 'Business profile' });
const preview = (page: Page) => page.getByRole('group', { name: 'Preview' });
const save = (page: Page) => page.getByRole('button', { name: 'Save profile' }).click();
const saved = (page: Page) => profile(page).getByText('Saved', { exact: true });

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

test('the whole profile can be changed and is there again later', async ({ page, accounts }) => {
  const { id } = await openProfile(page, accounts);
  await field(page, 'Business name').fill('Salon Sol');
  await field(page, 'Time zone').selectOption('Europe/Oslo');
  await field(page, 'Currency').selectOption('NOK');
  await field(page, 'Address').fill('Storgata 1, Oslo');
  await field(page, 'Phone').fill('+47 12 34 56 78');
  await field(page, 'Contact email').fill('hei@bookly.test');
  await page.getByRole('radio', { name: 'Terracotta' }).check({ force: true });
  await expect(field(page, 'Your own colour')).toHaveValue('#b3401c');
  await expect(preview(page)).toContainText('Salon Sol');
  await expect(preview(page)).toContainText('Storgata 1, Oslo');
  await save(page);
  await expect(saved(page)).toBeVisible();
  // The menu shows the new name at once.
  await expect(page.getByRole('button', { name: /Salon Sol/ }).first()).toBeVisible();

  const slug = `salon-sol-${id.slice(0, 8)}`;
  await field(page, 'Web address').fill(slug.toUpperCase());
  await expect(profile(page).getByText(`/b/${slug}`)).toBeVisible();
  await save(page);
  await expect(page.getByRole('dialog')).toContainText('stop working');
  await page.getByRole('button', { name: 'Change address' }).click();
  await expect(saved(page)).toBeVisible();

  await page.reload();
  for (const [label, value] of [
    ['Business name', 'Salon Sol'],
    ['Web address', slug],
    ['Time zone', 'Europe/Oslo'],
    ['Currency', 'NOK'],
    ['Address', 'Storgata 1, Oslo'],
    ['Phone', '+47 12 34 56 78'],
    ['Contact email', 'hei@bookly.test'],
    ['Your own colour', '#b3401c'],
  ] as const) {
    await expect(field(page, label)).toHaveValue(value);
  }
});

test('mistakes are explained and nothing typed is lost', async ({ page, accounts }) => {
  const { owner } = await openProfile(page, accounts);
  await field(page, 'Phone').fill('call me');
  await field(page, 'Your own colour').fill('green');
  await field(page, 'Address').fill('Bredgade 42');
  await save(page);
  await expect(page.getByText('Enter a phone number, such as')).toBeVisible();
  await expect(page.getByText('Enter a colour code, such as')).toBeVisible();
  await expect(field(page, 'Phone')).toHaveValue('call me');
  await expect(field(page, 'Phone')).toBeFocused();
  await expect(field(page, 'Address')).toHaveValue('Bredgade 42');
  await field(page, 'Phone').fill('');
  await field(page, 'Your own colour').fill('#FFD400');

  // An address that someone else has.
  const taken = await accounts.createBusiness(owner, 'Taken');
  const { slug } = taken as unknown as { slug: string };
  await field(page, 'Web address').fill(slug);
  await save(page);
  await page.getByRole('button', { name: 'Change address' }).click();
  await expect(page.getByText('Another business already uses this address.')).toBeVisible();
  await expect(field(page, 'Web address')).toHaveValue(slug);
});

test('the time zone stays while there are upcoming appointments', async ({ page, accounts }) => {
  const { owner, id: tenantId } = await openProfile(page, accounts);
  const { id: staffId } = await accounts.createStaff(owner, tenantId, 'Maren');
  const startsAt = new Date(Date.now() + 86_400_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  await accounts.createAppointment({ tenantId, staffId, startsAt, endsAt });
  await field(page, 'Time zone').selectOption('Europe/London');
  await field(page, 'Address').fill('Bredgade 42');
  await save(page);
  await expect(page.getByText('You have upcoming appointments')).toBeVisible();
  await expect(field(page, 'Time zone')).toBeFocused();
  await expect(field(page, 'Time zone')).toHaveValue('Europe/London');
  await expect(field(page, 'Address')).toHaveValue('Bredgade 42');
});

test('the colour changes the preview, but not the dashboard', async ({ page, accounts }) => {
  await openProfile(page, accounts);
  const color = (target: ReturnType<Page['locator']>) =>
    target.evaluate((element) => getComputedStyle(element).backgroundColor);
  const button = page.getByRole('button', { name: 'Save profile' });
  const before = await color(button);
  await field(page, 'Your own colour').fill('#1d4ed8');
  await expect(page.getByRole('radio', { name: 'Blue' })).toBeChecked();
  await expect.poll(() => color(preview(page).getByText('Continue'))).toBe('rgb(29, 78, 216)');
  expect(await color(button)).toBe(before);
  // Half a code keeps the last complete one.
  await field(page, 'Your own colour').fill('#1d4');
  expect(await color(preview(page).getByText('Continue'))).toBe('rgb(29, 78, 216)');
});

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

test('is accessible and fits the screen', async ({ page, accounts }) => {
  await openProfile(page, accounts);
  await field(page, 'Phone').fill('call me');
  await save(page);
  await expect(page.getByText('Enter a phone number, such as')).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Web address').fill('something-else');
  await clickUntil(page.getByRole('button', { name: 'Save profile' }), page.getByRole('dialog'));
  await expectAccessible(page);
});
