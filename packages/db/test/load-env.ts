import { existsSync } from 'node:fs';

// CI sets the variables itself.
const root = `${import.meta.dirname}/../../..`;
for (const file of [`${root}/.env`, `${root}/infra/local/.env`]) {
  if (existsSync(file)) process.loadEnvFile(file);
}
