import type { RealtimeClient } from '@supabase/realtime-js';
import type { LivePass } from './live-pass';

/** Renewed this long before it ends. The client asks every 25 seconds. */
const SPARE_MS = 2 * 60_000;
const LONGEST_PAUSE_MS = 60_000;

/**
 * Listens on the channel of the pass until the returned function is called. `onSignal`
 * also runs after connecting, because something may have changed before.
 */
export function listen(loadPass: () => Promise<LivePass | null>, onSignal: () => void): () => void {
  let isStopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let client: RealtimeClient | undefined;

  const disconnect = () => {
    const old = client;
    client = undefined;
    void old?.disconnect();
  };

  const retry = () => {
    if (isStopped) return;
    disconnect();
    clearTimeout(timer);
    const pause = Math.min(1000 * 2 ** failures++, LONGEST_PAUSE_MS);
    timer = setTimeout(() => void connect(), pause * (0.5 + Math.random() / 2));
  };

  // The client can connect again itself, but only with the pass it started with, which
  // is in its address. So each attempt gets a new client.
  const connect = async () => {
    try {
      const loaded = await loadPass();
      const { RealtimeClient } = await import('@supabase/realtime-js');
      if (isStopped || !loaded) return;
      let pass = loaded;
      let renewAt = Date.now() + pass.expiresInSec * 1000 - SPARE_MS;
      const current = new RealtimeClient(pass.url, {
        params: { apikey: pass.token },
        accessToken: async () => {
          if (Date.now() >= renewAt) {
            const next = await loadPass();
            // Without a new one, Realtime closes the channel when the old one ends.
            if (next) {
              pass = next;
              renewAt = Date.now() + pass.expiresInSec * 1000 - SPARE_MS;
            }
          }
          return pass.token;
        },
      });
      client = current;
      current
        .channel(pass.channel, { config: { private: true } })
        .on('broadcast', { event: 'changed' }, onSignal)
        .subscribe((status) => {
          // Of an earlier attempt.
          if (client !== current) return;
          if (status === 'SUBSCRIBED') {
            failures = 0;
            onSignal();
          } else retry();
        });
    } catch {
      retry();
    }
  };

  void connect();
  return () => {
    isStopped = true;
    clearTimeout(timer);
    disconnect();
  };
}
