-- Lookups that run before the tenant is known. They are SECURITY DEFINER, so they
-- run as the table owner and bypass RLS. Each returns only IDs and routing data.
-- A new one needs approval, and an entry in test/schema.test.ts.
--
-- The empty search_path stops a caller from swapping in a table of their own.

CREATE FUNCTION app.find_tenant_id_by_slug(slug text)
  RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT t.id FROM app.tenants t WHERE t.slug = $1
  $$;

-- The user ID must come from a verified login, never from the request.
CREATE FUNCTION app.find_memberships_by_user(user_id uuid)
  RETURNS TABLE (tenant_id uuid, role app.member_role)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT m.tenant_id, m.role FROM app.memberships m WHERE m.user_id = $1 ORDER BY m.created_at
  $$;

-- Also finds expired and used invitations, so the app can say what is wrong. The
-- caller must check expires_at and accepted_at before accepting one.
CREATE FUNCTION app.find_invitation_by_token_hash(token_hash text)
  RETURNS TABLE (invitation_id uuid, tenant_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
  AS $$
    SELECT i.id, i.tenant_id FROM app.invitations i WHERE i.token_hash = $1
  $$;

-- PostgreSQL lets everyone run a new function unless told otherwise.
REVOKE ALL ON FUNCTION
  app.find_tenant_id_by_slug(text),
  app.find_memberships_by_user(uuid),
  app.find_invitation_by_token_hash(text)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  app.find_tenant_id_by_slug(text),
  app.find_memberships_by_user(uuid),
  app.find_invitation_by_token_hash(text)
TO bookly_app;
