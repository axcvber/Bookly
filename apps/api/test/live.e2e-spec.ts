import { randomUUID } from 'node:crypto';
import { addTestAppointment, testEnv } from '@bookly/db/testing';
import type { BusinessResponse, LivePassResponse, StaffResponse } from '@bookly/shared';
import { SignJWT } from 'jose';
import { startApi, type TestApi, type TestUser } from './api.js';

// With the real Realtime, through the same proxy as in production.

interface Message {
  event: string;
  ref: string | null;
  payload: { status?: string; event?: string; payload?: object };
}

let api: TestApi;
let owner: TestUser;
let mine: string;
let other: string;
let staffId: string;
const sockets: WebSocket[] = [];

const newBusiness = async (user: TestUser) => {
  const created = await api
    .call('post', '/businesses', user.token)
    .send({ name: 'Live', timezone: 'UTC', currency: 'EUR' });
  return (created.body as BusinessResponse).id;
};

beforeAll(async () => {
  api = await startApi();
  const [first, second] = await Promise.all([api.signUp(), api.signUp()]);
  owner = first;
  [mine, other] = await Promise.all([newBusiness(first), newBusiness(second)]);
  const staff = await api
    .call('post', `/businesses/${mine}/staff`, owner.token)
    .send({ name: 'Maren', title: null, membershipId: null, serviceIds: [] });
  staffId = (staff.body as StaffResponse).id;
});
afterAll(async () => {
  for (const socket of sockets) socket.close();
  await api.stop();
});

const getPass = async () =>
  (await api.call('post', `/businesses/${mine}/calendar/live-pass`, owner.token))
    .body as LivePassResponse;

const makePass = (secret: string, expires: string) =>
  new SignJWT({ role: 'authenticated', tenant_id: mine })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setExpirationTime(expires)
    .sign(new TextEncoder().encode(secret));

/** Null if Realtime does not even open the connection. */
async function connect(token: string) {
  const url = `${testEnv('REALTIME_URL')}/websocket?vsn=1.0.0&apikey=${token}`;
  const socket = new WebSocket(url);
  sockets.push(socket);
  const messages: Message[] = [];
  const waiting = new Set<() => void>();
  socket.onmessage = ({ data }) => {
    messages.push(JSON.parse(String(data)) as Message);
    for (const check of waiting) check();
  };
  const isOpen = await new Promise<boolean>((resolve) => {
    socket.onopen = () => resolve(true);
    socket.onerror = () => resolve(false);
  });
  if (!isOpen) return null;

  const next = (matches: (message: Message) => boolean) =>
    new Promise<Message>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No such message')), 10_000);
      const check = () => {
        const found = messages.find(matches);
        if (!found) return;
        clearTimeout(timer);
        waiting.delete(check);
        resolve(found);
      };
      waiting.add(check);
      check();
    });
  /** The status of the answer. */
  const send = async (channel: string, event: string, payload: object) => {
    const ref = randomUUID();
    const message = { topic: `realtime:${channel}`, event, payload, ref, join_ref: 'join' };
    socket.send(JSON.stringify(message));
    return (await next((answer) => answer.ref === ref)).payload.status;
  };
  return {
    messages,
    next,
    send,
    join: (channel: string) =>
      send(channel, 'phx_join', {
        config: { private: true, broadcast: { ack: true } },
        access_token: token,
      }),
  };
}

const isSignal = ({ event }: Message) => event === 'broadcast';

it('tells a member that the calendar changed, and nothing else', async () => {
  const pass = await getPass();
  expect(pass).toMatchObject({ channel: `calendar:${mine}`, expiresInSec: 600 });
  const connection = await connect(pass.token);
  expect(await connection?.join(pass.channel)).toBe('ok');

  // After a quiet time Realtime says "ok" a moment before it really listens, and a signal
  // in between is lost. So there are more changes until one arrives.
  let hasArrived = false;
  const arrived = connection?.next(isSignal).finally(() => (hasArrived = true));
  for (let day = 1; !hasArrived && day <= 9; day++) {
    const startsAt = new Date(Date.UTC(2099, 11, day, 10));
    const endsAt = new Date(Date.UTC(2099, 11, day, 10, 45));
    await addTestAppointment(api.db, { tenantId: mine, staffId, startsAt, endsAt });
    await Promise.race([arrived, new Promise((resolve) => setTimeout(resolve, 1000))]);
  }
  const signal = await arrived;
  expect(signal?.payload.event).toBe('changed');
  expect(Object.keys(signal?.payload.payload ?? {})).toEqual(['id']);
});

it('does not let a member listen to another business', async () => {
  const connection = await connect((await getPass()).token);
  expect(await connection?.join(`calendar:${other}`)).toBe('error');
});

it('does not let a member send signals', async () => {
  const pass = await getPass();
  const connection = await connect(pass.token);
  expect(await connection?.join(pass.channel)).toBe('ok');
  const payload = { type: 'broadcast', event: 'changed', payload: {} };
  expect(await connection?.send(pass.channel, 'broadcast', payload)).toBe('error');
});

it('only opens a connection with a valid pass', async () => {
  const refused = {
    nothing: '',
    'a login': owner.token,
    'the key of the web app': testEnv('SUPABASE_PUBLISHABLE_KEY'),
    'a pass that is over': await makePass(testEnv('REALTIME_JWT_SECRET'), '-1s'),
    'a pass signed by someone else': await makePass('x'.repeat(64), '10m'),
  };
  // Together, because Realtime takes a few seconds to refuse each.
  const opened = await Promise.all(
    Object.entries(refused).map(async ([name, token]) => ((await connect(token)) ? [name] : [])),
  );
  expect(opened.flat()).toEqual([]);
});

it('gives no pass to people outside the business', async () => {
  const path = `/businesses/${other}/calendar/live-pass`;
  expect((await api.call('post', path, owner.token)).status).toBe(404);
  expect((await api.call('post', path)).status).toBe(401);
});
