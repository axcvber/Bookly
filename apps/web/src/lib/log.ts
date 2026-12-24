import 'server-only';

type Fields = Record<string, string | number | undefined>;

/**
 * One JSON object per line in production, like the API and the worker. Pass only
 * codes, IDs and route patterns: never emails, names, tokens or real addresses.
 */
export function log(level: 'info' | 'error', message: string, fields: Fields = {}): void {
  const write = level === 'error' ? console.error : console.log;
  if (process.env.NODE_ENV === 'production') {
    write(JSON.stringify({ level, timestamp: Date.now(), message, context: 'Web', ...fields }));
  } else {
    write(message, fields);
  }
}

/** Without the message of the error, because that can quote customer data. */
export function describeError(error: unknown): Fields {
  if (!(error instanceof Error)) return { error: 'not an Error' };
  const frames = error.stack?.split('\n').filter((line) => /^\s+at /.test(line)) ?? [];
  return {
    error: error.name,
    ...('code' in error && typeof error.code === 'string' && { code: error.code }),
    ...('digest' in error && typeof error.digest === 'string' && { reference: error.digest }),
    stack: frames.join('\n'),
  };
}
