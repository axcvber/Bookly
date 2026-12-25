import type { Instrumentation } from 'next';

/** Next.js calls this once, before the server accepts requests. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}

/** Next.js calls this for every error on the server that nobody caught. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { logRequestError } = await import('@/lib/logging/log-request-error');
  logRequestError(error, request, context);
};
