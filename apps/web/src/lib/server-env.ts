import 'server-only';
import { validateEnv, type Env } from '@/env';

/** The only place that reads settings while the app runs. */
export const getEnv = (): Env => validateEnv(process.env);
