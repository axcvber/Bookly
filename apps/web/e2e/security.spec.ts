import { expect, test } from './accounts';

const nonceOf = (policy = '') => /'nonce-([^']+)'/.exec(policy)?.[1];

test('every page has the security policy and marks its scripts', async ({ request }) => {
  const nonces = new Set<string | undefined>();
  const paths = [
    '/login',
    '/signup',
    '/forgot-password',
    '/reset-password?token_hash=x',
    '/auth/confirm?token_hash=x',
    '/invite/x',
    '/does-not-exist',
  ];
  for (const path of paths) {
    const response = await request.get(path);
    const headers = response.headers();
    const nonce = nonceOf(headers['content-security-policy']);
    expect(nonce, path).toBeTruthy();
    nonces.add(nonce);

    const scripts = (await response.text()).match(/<script\b[^>]*>/g) ?? [];
    expect(scripts.length, path).toBeGreaterThan(0);
    expect(
      scripts.filter((script) => !script.includes(`nonce="${nonce}"`)),
      path,
    ).toEqual([]);

    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['strict-transport-security']).toBeTruthy();
    expect(headers['x-powered-by']).toBeUndefined();
  }
  expect(nonces.size).toBe(paths.length);
});

test.describe('a script from somewhere else', () => {
  test('does not run', async ({ browser, baseURL }) => {
    // Its own page, because it breaks the policy on purpose.
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.route('**/login', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        '</body>',
        '<script>window.injected = true</script><img src="x" onerror="window.injected = true"></body>',
      );
      await route.fulfill({ response, body });
    });
    const blocked = page.waitForEvent('console', (message) =>
      message.text().includes('Content Security Policy'),
    );
    await page.goto(new URL('/login', baseURL).href);
    await blocked;
    expect(await page.evaluate(() => 'injected' in window)).toBe(false);
    await context.close();
  });
});

test('Google sign-in starts at the public address of Supabase', async ({ request }) => {
  const response = await request.get('/auth/google', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers()['location']).toMatch(/^http:\/\/supabase\.test\/auth\/v1\/authorize\?/);
});
