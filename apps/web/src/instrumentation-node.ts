import { validateEnv } from './env';

try {
  validateEnv(process.env);
} catch (error) {
  // `next start` survives an error thrown here and answers every request with a
  // 500. Exiting makes a bad deployment fail visibly instead.
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
