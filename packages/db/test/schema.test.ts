import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { app, auth, disconnect, migrator } from './clients.js';

afterAll(disconnect);

describe.each([
  ['bookly_app', app],
  ['bookly_migrator', migrator],
])('%s', (name, client) => {
  it('is an ordinary role that RLS applies to', async () => {
    const rows = await client.$queryRaw`
      select current_user::text as name, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
      from pg_roles where rolname = current_user`;
    expect(rows).toEqual([
      { name, rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false },
    ]);
  });

  it('cannot read logins', async () => {
    await expect(client.$queryRaw`select id from auth.users`).rejects.toThrow(/permission denied/);
  });
});

it('bookly_app owns nothing and belongs to no other role', async () => {
  const rows = await app.$queryRaw`
    select relname::text as name from pg_class where relowner = 'bookly_app'::regrole
    union all select nspname::text from pg_namespace where nspowner = 'bookly_app'::regrole
    union all select roleid::regrole::text from pg_auth_members
      where member = 'bookly_app'::regrole`;
  expect(rows).toEqual([]);
});

it('bookly_app cannot create tables', async () => {
  await expect(app.$executeRaw`create table app.sneaky (id int)`).rejects.toThrow(
    /permission denied/,
  );
});

// These look at every table, so a new one without protection fails here.
describe('every table in the app schema', () => {
  it('has RLS and at least one policy', async () => {
    const rows = await auth.$queryRaw`
      select c.relname::text as name from pg_class c
      where c.relnamespace = 'app'::regnamespace and c.relkind in ('r', 'p')
        and c.relname <> '_prisma_migrations'
        and not (c.relrowsecurity and exists (select from pg_policy where polrelid = c.oid))`;
    expect(rows).toEqual([]);
  });

  it('is closed to everyone except bookly_app', async () => {
    const rows = await auth.$queryRaw`
      select c.relname::text as name, coalesce(r.rolname, 'PUBLIC')::text as role
      from pg_class c
      cross join lateral aclexplode(c.relacl) acl
      left join pg_roles r on r.oid = acl.grantee
      where c.relnamespace = 'app'::regnamespace
        and (r.rolname is null or r.rolname not in ('bookly_app', 'bookly_migrator')
          or (r.rolname = 'bookly_app' and c.relname = '_prisma_migrations'))`;
    expect(rows).toEqual([]);
  });
});

it('schema.prisma matches the migrations', async () => {
  const { stdout } = await promisify(execFile)(
    `${import.meta.dirname}/../node_modules/.bin/prisma`,
    [
      ...['migrate', 'diff', '--script'],
      ...['--from-migrations', 'prisma/migrations', '--to-schema', 'prisma/schema.prisma'],
    ],
    { cwd: `${import.meta.dirname}/..` },
  );
  expect(stdout.trim()).toBe('-- This is an empty migration.');
});
