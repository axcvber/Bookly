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

// Foreign key checks ignore RLS, so without tenant_id in the key a row could
// point at another tenant's data.
it('foreign keys between tenant tables include tenant_id', async () => {
  const rows = await auth.$queryRaw`
    select c.conname::text as name from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'app'::regnamespace
      -- Both tables belong to a tenant...
      and exists (select from pg_attribute where attrelid = c.confrelid and attname = 'tenant_id')
      -- ...but the key does not pair tenant_id with tenant_id.
      and not exists (
        select from unnest(c.conkey, c.confkey) as pair (own, other)
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = pair.own
        join pg_attribute b on b.attrelid = c.confrelid and b.attnum = pair.other
        where a.attname = 'tenant_id' and b.attname = 'tenant_id')`;
  expect(rows).toEqual([]);
});

// These functions bypass RLS. Add one here only after it has been approved.
it('only the approved functions are SECURITY DEFINER, and each is locked down', async () => {
  const rows = await auth.$queryRaw`
    select p.oid::regprocedure::text as name, p.proowner::regrole::text as owner,
      p.proconfig as config,
      array(select coalesce(r.rolname, 'PUBLIC')::text
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
        left join pg_roles r on r.oid = acl.grantee order by 1) as callers
    from pg_proc p
    where p.pronamespace = 'app'::regnamespace and p.prosecdef
      -- Functions of extensions are not ours.
      and not exists (select from pg_depend where objid = p.oid and deptype = 'e')
    order by 1`;
  const lockedDown = {
    owner: 'bookly_migrator',
    config: ['search_path=""'],
    callers: ['bookly_app', 'bookly_migrator'],
  };
  expect(rows).toEqual([
    { name: 'app.find_appointment_by_manage_token_hash(text)', ...lockedDown },
    { name: 'app.find_due_appointments(timestamp with time zone,integer)', ...lockedDown },
    { name: 'app.find_due_notifications(timestamp with time zone,integer)', ...lockedDown },
    { name: 'app.find_invitation_by_token_hash(text)', ...lockedDown },
    { name: 'app.find_memberships_by_user(uuid)', ...lockedDown },
    { name: 'app.find_tenant_id_by_slug(text)', ...lockedDown },
    { name: 'app.find_tenant_id_by_stripe_account(text)', ...lockedDown },
  ]);
});

// Prisma does not know this constraint, so a migration could drop it unnoticed.
it('appointments_no_overlap exists and is as strict as it was designed', async () => {
  const rows = await auth.$queryRaw`
    select conrelid::regclass::text as table, convalidated as validated,
      condeferrable as deferrable, pg_get_constraintdef(oid) as definition
    from pg_constraint where conname = 'appointments_no_overlap'`;
  expect(rows).toEqual([
    {
      ...{ table: 'app.appointments', validated: true, deferrable: false },
      definition:
        "EXCLUDE USING gist (staff_id WITH =, tstzrange(blocked_from, blocked_to, '[)'::text) WITH &&) " +
        "WHERE ((status = ANY (ARRAY['held'::app.appointment_status, 'confirmed'::app.appointment_status])))",
    },
  ]);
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
