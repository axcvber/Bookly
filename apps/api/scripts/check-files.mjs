// Proves that a storage works with exactly the code the API uses:
//   pnpm files:check                          the local Supabase Storage
//   pnpm files:check infra/dokploy/.env.r2    Cloudflare R2, see infra/dokploy/README.md
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { FilesService } from '../dist/files/files.service.js';

const root = resolve(import.meta.dirname, '../../..');
process.loadEnvFile(resolve(root, process.argv[2] ?? '.env'));

const names = ['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];
const missing = [...names, 'FILES_URL'].filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`Missing: ${missing.join(', ')}`);
  process.exit(1);
}

const files = new FilesService(new ConfigService());
const key = `check/${randomUUID()}.png`;
const url = files.urlOf(key);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function step(name, run) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    // The name, such as InvalidAccessKeyId, but never the request with the key.
    console.log(`FAIL  ${name}: ${error.name === 'Error' ? error.message : error.name}`);
    process.exitCode = 1;
  }
}

console.log(`Checking ${new URL(process.env.S3_ENDPOINT).host} and ${new URL(url).origin}`);
await step('upload', () => files.save(key, png, 'image/png'));
await step('open it through the public address', async () => {
  const response = await fetch(url);
  if (response.status !== 200) throw new Error(`it answered ${response.status}`);
  if (response.headers.get('content-type') !== 'image/png') throw new Error('wrong type');
  if (!response.headers.get('cache-control')?.includes('immutable')) {
    throw new Error('browsers would not keep it');
  }
  if (!Buffer.from(await response.arrayBuffer()).equals(png)) throw new Error('other content');
});
await step('strangers cannot upload', async () => {
  const target = `${process.env.S3_ENDPOINT.replace(/\/$/, '')}/${process.env.S3_BUCKET}/${key}`;
  const response = await fetch(target, { method: 'PUT', body: 'x' });
  if (response.ok) throw new Error('someone without a key could upload');
});
await step('delete', async () => {
  await files.remove(key);
  // Another address, because the first one may still be in a cache.
  const response = await fetch(`${url}?${randomUUID()}`);
  if (response.ok) throw new Error('it is still there');
});
files.onApplicationShutdown();
