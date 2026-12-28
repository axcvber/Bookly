import { randomUUID } from 'node:crypto';
import type { BusinessResponse, InvitationResponse } from '@bookly/shared';
import { startApi, type TestApi, type TestUser } from './api.js';

let api: TestApi;
let owner: TestUser;
let business: BusinessResponse;

const input = { name: 'Atelier Nord', timezone: 'Europe/Copenhagen', currency: 'EUR' };

beforeAll(async () => {
  api = await startApi();
  owner = await api.signUp();
  const response = await api.call('post', '/businesses', owner.token).send(input);
  expect(response.status).toBe(201);
  business = response.body as BusinessResponse;
});
afterAll(() => api.stop());

const invitationsPath = (tenantId = business.id) => `/businesses/${tenantId}/invitations`;

async function invite(email: string, role = 'staff', token = owner.token) {
  return api.call('post', invitationsPath(), token).send({ email, role });
}

const tokenOf = (body: unknown) => (body as InvitationResponse).url.split('/').at(-1);
const accept = (user: TestUser, token: unknown) =>
  api.call('post', '/invitations/accept', user.token).send({ token });

describe('POST /businesses', () => {
  it('creates a business that the owner then sees', async () => {
    expect(business).toEqual({
      ...input,
      id: business.id,
      slug: business.slug,
      logoUrl: null,
      role: 'owner',
    });
    expect(business.slug).toMatch(/^atelier-nord/);
    const me = await api.call('get', '/me', owner.token);
    expect(me.body).toEqual({ id: owner.id, email: owner.email, businesses: [business] });
  });

  it('names every wrong field', async () => {
    const response = await api
      .call('post', '/businesses', owner.token)
      .send({ name: '', timezone: 'Mars/Base' });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      code: 'INVALID_INPUT',
      issues: [
        expect.stringMatching(/^name: /),
        expect.stringMatching(/^timezone: /),
        expect.stringMatching(/^currency: /),
      ],
    });
  });

  it('does not repeat broken JSON back', async () => {
    const response = await api
      .call('post', '/businesses', owner.token)
      .set('content-type', 'application/json')
      .send('{"name": "secret-value');
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ code: 'INVALID_INPUT', message: 'The request is not valid.' });
  });

  it('cannot choose the ID, the address or the role', async () => {
    const id = randomUUID();
    const response = await api
      .call('post', '/businesses', owner.token)
      .send({ ...input, id, slug: 'chosen', role: 'staff' });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ role: 'owner' });
    expect(response.body).not.toMatchObject({ id });
    expect(response.body).not.toMatchObject({ slug: 'chosen' });
  });
});

describe('inviting and joining', () => {
  it('refuses to invite someone who is on the team, also in capital letters', async () => {
    const response = await invite(owner.email.toUpperCase());
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: 'ALREADY_MEMBER' });
  });

  it('works from the link to the shared business', async () => {
    const guest = await api.signUp();
    const invitation = await invite(guest.email.toUpperCase(), 'admin');
    expect(invitation.status).toBe(201);
    expect((invitation.body as InvitationResponse).url).toMatch(
      /^http:\/\/localhost:3000\/invite\/[\w-]{43}$/,
    );

    const joined = await accept(guest, tokenOf(invitation.body));
    expect(joined.status).toBe(200);
    expect(joined.body).toEqual({ tenantId: business.id, role: 'admin' });

    const me = await api.call('get', '/me', guest.token);
    expect(me.body).toMatchObject({ businesses: [{ id: business.id, role: 'admin' }] });
  });

  it('does not let staff invite', async () => {
    const staff = await api.signUp();
    await accept(staff, tokenOf((await invite(staff.email)).body));
    const response = await invite('someone@bookly.test', 'staff', staff.token);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'ROLE_NOT_ALLOWED' });
  });

  it.each([
    ['an owner', { email: 'someone@bookly.test', role: 'owner' }],
    ['a bad email', { email: 'nobody', role: 'staff' }],
    ['nothing', {}],
  ])('refuses to invite %s', async (_name, body) => {
    const response = await api.call('post', invitationsPath(), owner.token).send(body);
    expect(response.status).toBe(400);
  });

  it('hides whether a business exists from everyone else', async () => {
    const outsider = await api.signUp();
    const body = { email: 'someone@bookly.test', role: 'staff' };
    const answers = await Promise.all(
      [business.id, randomUUID(), 'not-a-uuid'].map((id) =>
        api.call('post', invitationsPath(id), outsider.token).send(body),
      ),
    );
    for (const { status, body: answer } of answers) {
      expect(status).toBe(404);
      expect(answer).toEqual({
        code: 'BUSINESS_NOT_FOUND',
        message: 'This business does not exist.',
      });
    }
  });

  it('refuses someone with another email address', async () => {
    const [guest, thief] = [await api.signUp(), await api.signUp()];
    const token = tokenOf((await invite(guest.email)).body);
    const response = await accept(thief, token);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'INVITATION_WRONG_EMAIL' });
  });

  it('answers 404 to an unknown link and 400 to a missing one', async () => {
    const unknown = await accept(owner, 'unknown');
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ code: 'INVITATION_NOT_FOUND' });
    expect((await accept(owner, undefined)).status).toBe(400);
  });
});

it('lets nobody invite more than 20 people a day, whatever their business is called', async () => {
  const sender = await api.signUp();
  const path = async () => {
    const created = await api.call('post', '/businesses', sender.token).send(input);
    return invitationsPath((created.body as BusinessResponse).id);
  };
  const [first, second] = [await path(), await path()];
  const send = async (to: string) =>
    api
      .call('post', to, sender.token)
      .send({ email: `${randomUUID()}@bookly.test`, role: 'staff' });
  for (let count = 0; count < 20; count++) {
    expect((await send(count % 2 ? first : second)).status).toBe(201);
  }
  const refused = await send(first);
  expect(refused.status).toBe(429);
  expect(refused.body).toMatchObject({ code: 'RATE_LIMITED' });
});
