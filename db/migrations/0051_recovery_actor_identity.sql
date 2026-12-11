-- Apply inside the same transaction as the reviewed application restore.
-- The restore omits the twelve legacy Auth FKs and supplies pg_temp.recovery_actor_profiles.
SET LOCAL search_path = pg_catalog, pg_temp;

DO $$
BEGIN
  IF current_database() <> 'neondb' OR current_user <> 'neondb_owner'
     OR to_regclass('pg_temp.recovery_actor_profiles') IS NULL
     OR to_regprocedure('public.worker_read_schedule_dependencies(uuid,uuid,uuid,boolean)') IS NULL
     OR EXISTS (
       SELECT FROM pg_constraint
       WHERE connamespace = 'public'::regnamespace AND confrelid = 'neon_auth."user"'::regclass
     ) THEN
    RAISE EXCEPTION 'Expected the reviewed 0045 application restore with legacy Auth FKs omitted.';
  END IF;

  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'jlproject_identity_executor') THEN
    CREATE ROLE jlproject_identity_executor NOLOGIN NOINHERIT;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'jlproject_identity_executor'
    AND (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
    OR EXISTS (SELECT FROM pg_auth_members
      WHERE roleid = 'jlproject_identity_executor'::regrole AND member <> 'neondb_owner'::regrole
         OR member = 'jlproject_identity_executor'::regrole) THEN
    RAISE EXCEPTION 'Unexpected identity executor role or membership.';
  END IF;
END;
$$;

CREATE TABLE public.application_actors (
  id uuid PRIMARY KEY,
  display_name text,
  member_email text
);

CREATE TABLE public.application_actor_auth_bindings (
  auth_user_id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.application_actors(id) ON DELETE RESTRICT,
  bind_operation_id uuid NOT NULL UNIQUE,
  bound_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  bound_by_role name NOT NULL DEFAULT session_user,
  bound_by_actor_id uuid REFERENCES public.application_actors(id) ON DELETE RESTRICT,
  bind_reference text NOT NULL CHECK (btrim(bind_reference) <> ''),
  bind_reason text NOT NULL CHECK (btrim(bind_reason) <> ''),
  revoke_operation_id uuid UNIQUE,
  revoked_at timestamptz,
  revoked_by_role name,
  revoke_reference text CHECK (btrim(revoke_reference) <> ''),
  revoke_reason text CHECK (btrim(revoke_reason) <> ''),
  -- A revoked UUID stays reserved without blocking provider-managed account deletion.
  live_auth_user_id uuid GENERATED ALWAYS AS
    (CASE WHEN revoked_at IS NULL THEN auth_user_id END) STORED
    REFERENCES neon_auth."user"(id) ON DELETE RESTRICT,
  CHECK (num_nonnulls(revoke_operation_id, revoked_at, revoked_by_role, revoke_reference, revoke_reason) IN (0, 5))
);

CREATE UNIQUE INDEX application_actor_one_live_binding
  ON public.application_actor_auth_bindings(actor_id) WHERE revoked_at IS NULL;
CREATE INDEX application_actor_binding_live_auth_idx
  ON public.application_actor_auth_bindings(live_auth_user_id) WHERE live_auth_user_id IS NOT NULL;

DO $$
DECLARE
  source_column record;
BEGIN
  FOR source_column IN SELECT * FROM (VALUES
    ('workspace_memberships', 'auth_user_id'),
    ('products', 'created_by'), ('products', 'updated_by'),
    ('product_disciplines', 'created_by'), ('product_disciplines', 'updated_by'),
    ('discipline_stages', 'created_by'), ('discipline_stages', 'updated_by'),
    ('stage_activities', 'created_by'), ('stage_activities', 'updated_by'),
    ('business_targets', 'created_by'), ('import_batches', 'created_by'),
    ('initial_schedule_revisions', 'created_by')
  ) AS source_columns(table_name, column_name) LOOP
    EXECUTE format('INSERT INTO public.application_actors (id)
      SELECT DISTINCT %I FROM public.%I WHERE %I IS NOT NULL ON CONFLICT (id) DO NOTHING',
      source_column.column_name, source_column.table_name, source_column.column_name);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I)
      REFERENCES public.application_actors(id) ON DELETE RESTRICT',
      source_column.table_name, source_column.table_name || '_' || source_column.column_name || '_fkey',
      source_column.column_name);
  END LOOP;
  IF EXISTS (SELECT FROM pg_temp.recovery_actor_profiles AS profile
    LEFT JOIN public.application_actors AS actor ON actor.id = profile.actor_id
    WHERE actor.id IS NULL)
    OR EXISTS (SELECT FROM public.workspace_memberships AS membership
      LEFT JOIN pg_temp.recovery_actor_profiles AS profile ON profile.actor_id = membership.auth_user_id
      WHERE NULLIF(btrim(profile.member_email), '') IS NULL) THEN
    RAISE EXCEPTION 'Recovery profiles do not reconcile with restored actors and members.';
  END IF;
  UPDATE public.application_actors AS actor
  SET display_name = profile.display_name, member_email = profile.member_email
  FROM pg_temp.recovery_actor_profiles AS profile WHERE profile.actor_id = actor.id;
END;
$$;

CREATE FUNCTION public.resolve_application_actor(p_auth_user_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
RETURN (
  SELECT binding.actor_id
  FROM public.application_actor_auth_bindings AS binding
  JOIN neon_auth."user" AS account ON account.id = binding.live_auth_user_id
  WHERE binding.live_auth_user_id = p_auth_user_id
    AND account."emailVerified" IS TRUE AND account.banned IS NOT TRUE
);

CREATE FUNCTION public.has_application_login(p_actor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
RETURN EXISTS (
  SELECT FROM public.application_actor_auth_bindings AS binding
  JOIN neon_auth."user" AS account ON account.id = binding.live_auth_user_id
  WHERE binding.actor_id = p_actor_id AND binding.revoked_at IS NULL
    AND account."emailVerified" IS TRUE AND account.banned IS NOT TRUE
);

CREATE FUNCTION public.has_other_usable_administrator(p_workspace_id uuid, p_excluded_actor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
RETURN EXISTS (
  SELECT FROM public.workspace_memberships
  WHERE workspace_id = p_workspace_id AND auth_user_id <> p_excluded_actor_id
    AND active AND role = 'admin' AND public.has_application_login(auth_user_id)
);

CREATE FUNCTION public.lock_application_identity_management()
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- A transaction that waited on the lock must count administrators from a fresh snapshot.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Identity management requires READ COMMITTED.' USING ERRCODE = '25000';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('jlproject.identity-management', 0));
END;
$$;

CREATE FUNCTION public.lock_application_editor_membership(p_workspace_id uuid, p_actor_id uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
RETURN EXISTS (
  SELECT FROM public.workspace_memberships
  WHERE workspace_id = p_workspace_id AND auth_user_id = p_actor_id
    AND active AND role IN ('admin', 'editor') AND public.has_application_login(p_actor_id)
  FOR SHARE
);

DO $$
DECLARE
  v_definition text := pg_get_functiondef('public.clone_product(uuid,uuid,uuid,text)'::regprocedure);
  v_original text := $old$PERFORM 1 FROM public.workspace_memberships
    WHERE workspace_id = p_workspace_id AND auth_user_id = p_actor_id
      AND active = true AND role IN ('admin', 'editor') FOR SHARE;
  IF NOT FOUND THEN$old$;
BEGIN
  IF length(v_definition) - length(replace(v_definition, v_original, '')) <> length(v_original) THEN
    RAISE EXCEPTION 'Product clone membership lock differs from the reviewed definition.';
  END IF;
  EXECUTE replace(v_definition, v_original,
    'IF NOT public.lock_application_editor_membership(p_workspace_id, p_actor_id) THEN');
END;
$$;

CREATE FUNCTION public.bind_application_actor(
  p_actor_id uuid, p_auth_user_id uuid, p_operation_id uuid, p_operator_ref text, p_reason text
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_email text;
BEGIN
  PERFORM public.lock_application_identity_management();
  IF p_operation_id IS NULL OR NULLIF(btrim(p_operator_ref), '') IS NULL OR NULLIF(btrim(p_reason), '') IS NULL
     OR NOT EXISTS (SELECT FROM public.application_actors WHERE id = p_actor_id)
     OR EXISTS (SELECT FROM public.application_actor_auth_bindings WHERE revoke_operation_id = p_operation_id) THEN
    RETURN false;
  END IF;

  SELECT email INTO v_email FROM neon_auth."user"
  WHERE id = p_auth_user_id AND "emailVerified" IS TRUE AND banned IS NOT TRUE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM public.application_actor_auth_bindings WHERE bind_operation_id = p_operation_id) THEN
    RETURN EXISTS (SELECT FROM public.application_actor_auth_bindings
      WHERE bind_operation_id = p_operation_id AND actor_id = p_actor_id AND auth_user_id = p_auth_user_id
        AND revoked_at IS NULL AND bound_by_actor_id IS NULL AND bound_by_role = session_user
        AND bind_reference = p_operator_ref AND bind_reason = p_reason);
  END IF;
  INSERT INTO public.application_actor_auth_bindings
    (actor_id, auth_user_id, bind_operation_id, bind_reference, bind_reason)
  VALUES (p_actor_id, p_auth_user_id, p_operation_id, p_operator_ref, p_reason)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;

  UPDATE public.application_actors SET member_email = v_email WHERE id = p_actor_id;
  RETURN true;
END;
$$;

CREATE FUNCTION public.revoke_application_actor_binding(
  p_auth_user_id uuid, p_operation_id uuid, p_operator_ref text, p_reason text
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_binding public.application_actor_auth_bindings%ROWTYPE;
BEGIN
  PERFORM public.lock_application_identity_management();
  IF p_operation_id IS NULL OR NULLIF(btrim(p_operator_ref), '') IS NULL OR NULLIF(btrim(p_reason), '') IS NULL
     OR EXISTS (SELECT FROM public.application_actor_auth_bindings
       WHERE bind_operation_id = p_operation_id OR (revoke_operation_id = p_operation_id AND auth_user_id <> p_auth_user_id)) THEN
    RETURN 'invalid';
  END IF;
  SELECT * INTO v_binding FROM public.application_actor_auth_bindings WHERE auth_user_id = p_auth_user_id;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_binding.revoked_at IS NOT NULL THEN
    IF v_binding.revoke_operation_id = p_operation_id AND v_binding.revoked_by_role = session_user
       AND v_binding.revoke_reference = p_operator_ref AND v_binding.revoke_reason = p_reason THEN RETURN 'revoked'; END IF;
    RETURN 'invalid';
  END IF;
  IF EXISTS (SELECT FROM public.workspace_memberships
    WHERE auth_user_id = v_binding.actor_id AND active AND role = 'admin'
      AND NOT public.has_other_usable_administrator(workspace_id, v_binding.actor_id)) THEN
    RETURN 'last_admin';
  END IF;

  UPDATE public.application_actor_auth_bindings SET revoke_operation_id = p_operation_id,
    revoked_at = clock_timestamp(), revoked_by_role = session_user,
    revoke_reference = p_operator_ref, revoke_reason = p_reason WHERE auth_user_id = p_auth_user_id;
  RETURN 'revoked';
END;
$$;

CREATE OR REPLACE FUNCTION public.add_workspace_membership(
  p_actor_id uuid, p_workspace_id uuid, p_new_user_id uuid, p_role text
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_actor_id uuid;
  v_revoked_at timestamptz;
  v_account record;
BEGIN
  PERFORM public.lock_application_identity_management();
  PERFORM 1 FROM public.workspaces WHERE id = p_workspace_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_application_login(p_actor_id)
     OR NOT EXISTS (SELECT FROM public.workspace_memberships WHERE workspace_id = p_workspace_id
       AND auth_user_id = p_actor_id AND active AND role = 'admin')
     OR p_role IS NULL OR p_role NOT IN ('admin', 'editor', 'viewer') THEN RETURN 'denied'; END IF;

  SELECT id, name, email, banned INTO v_account FROM neon_auth."user" WHERE id = p_new_user_id;
  IF NOT FOUND OR v_account.banned IS TRUE THEN RETURN 'missing_user'; END IF;
  SELECT actor_id, revoked_at INTO v_actor_id, v_revoked_at
  FROM public.application_actor_auth_bindings WHERE auth_user_id = p_new_user_id;
  IF v_revoked_at IS NOT NULL THEN RETURN 'missing_user'; END IF;
  IF v_actor_id IS NULL THEN
    INSERT INTO public.application_actors (id, display_name, member_email)
    VALUES (gen_random_uuid(), v_account.name, v_account.email) RETURNING id INTO v_actor_id;
    INSERT INTO public.application_actor_auth_bindings
      (auth_user_id, actor_id, bind_operation_id, bound_by_actor_id, bind_reference, bind_reason)
    VALUES (p_new_user_id, v_actor_id, gen_random_uuid(), p_actor_id, p_workspace_id::text, 'Workspace member creation');
  END IF;

  INSERT INTO public.workspace_memberships (workspace_id, auth_user_id, role, active)
  VALUES (p_workspace_id, v_actor_id, p_role, true)
  ON CONFLICT (workspace_id, auth_user_id) DO NOTHING;
  IF NOT FOUND THEN RETURN 'duplicate'; END IF;
  RETURN 'added';
END;
$$;

CREATE OR REPLACE FUNCTION public.update_workspace_membership(
  p_actor_id uuid, p_workspace_id uuid, p_membership_id uuid, p_role text, p_active boolean
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_membership public.workspace_memberships%ROWTYPE;
BEGIN
  PERFORM public.lock_application_identity_management();
  PERFORM 1 FROM public.workspaces WHERE id = p_workspace_id FOR UPDATE;
  IF NOT FOUND OR NOT public.has_application_login(p_actor_id)
     OR NOT EXISTS (SELECT FROM public.workspace_memberships WHERE workspace_id = p_workspace_id
       AND auth_user_id = p_actor_id AND active AND role = 'admin') THEN RETURN 'denied'; END IF;

  SELECT * INTO v_membership FROM public.workspace_memberships
  WHERE id = p_membership_id AND workspace_id = p_workspace_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF (p_role IS NULL) = (p_active IS NULL)
     OR (p_role IS NOT NULL AND p_role NOT IN ('admin', 'editor', 'viewer')) THEN RETURN 'invalid'; END IF;

  IF p_active IS TRUE AND NOT v_membership.active AND NOT public.has_application_login(v_membership.auth_user_id) THEN
    RETURN 'identity_unavailable';
  END IF;
  IF v_membership.role = 'admin' AND v_membership.active
     AND (COALESCE(p_role, v_membership.role) <> 'admin' OR COALESCE(p_active, v_membership.active) IS FALSE)
     AND NOT public.has_other_usable_administrator(p_workspace_id, v_membership.auth_user_id) THEN RETURN 'last_admin'; END IF;

  UPDATE public.workspace_memberships SET role = COALESCE(p_role, role), active = COALESCE(p_active, active)
  WHERE id = p_membership_id AND workspace_id = p_workspace_id;
  RETURN 'updated';
END;
$$;

GRANT jlproject_identity_executor TO neondb_owner WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY neondb_owner;
GRANT USAGE ON SCHEMA public, neon_auth TO jlproject_identity_executor;
GRANT CREATE ON SCHEMA public TO jlproject_identity_executor;
GRANT SELECT (id, name, email, "emailVerified", banned) ON neon_auth."user" TO jlproject_identity_executor;
GRANT SELECT, INSERT, UPDATE (member_email) ON public.application_actors TO jlproject_identity_executor;
GRANT SELECT, INSERT, UPDATE (revoke_operation_id, revoked_at, revoked_by_role, revoke_reference, revoke_reason)
  ON public.application_actor_auth_bindings TO jlproject_identity_executor;
GRANT SELECT, INSERT, UPDATE (role, active) ON public.workspace_memberships TO jlproject_identity_executor;
GRANT SELECT (id), UPDATE (name) ON public.workspaces TO jlproject_identity_executor;
ALTER FUNCTION public.resolve_application_actor(uuid) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.has_application_login(uuid) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.has_other_usable_administrator(uuid,uuid) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.lock_application_identity_management() OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.lock_application_editor_membership(uuid,uuid) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.bind_application_actor(uuid,uuid,uuid,text,text) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.revoke_application_actor_binding(uuid,uuid,text,text) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.add_workspace_membership(uuid,uuid,uuid,text) OWNER TO jlproject_identity_executor;
ALTER FUNCTION public.update_workspace_membership(uuid,uuid,uuid,text,boolean) OWNER TO jlproject_identity_executor;
SET LOCAL ROLE jlproject_identity_executor;
REVOKE ALL ON FUNCTION public.resolve_application_actor(uuid), public.has_application_login(uuid),
  public.has_other_usable_administrator(uuid,uuid), public.lock_application_identity_management(),
  public.lock_application_editor_membership(uuid,uuid), public.bind_application_actor(uuid,uuid,uuid,text,text),
  public.revoke_application_actor_binding(uuid,uuid,text,text), public.add_workspace_membership(uuid,uuid,uuid,text),
  public.update_workspace_membership(uuid,uuid,uuid,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_application_actor(uuid), public.add_workspace_membership(uuid,uuid,uuid,text),
  public.update_workspace_membership(uuid,uuid,uuid,text,boolean),
  public.lock_application_editor_membership(uuid,uuid) TO jlproject_worker;
GRANT EXECUTE ON FUNCTION public.bind_application_actor(uuid,uuid,uuid,text,text),
  public.revoke_application_actor_binding(uuid,uuid,text,text) TO neondb_owner;
RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM jlproject_identity_executor;
REVOKE jlproject_identity_executor FROM neondb_owner GRANTED BY neondb_owner;
REVOKE INSERT, UPDATE ON public.workspace_memberships FROM jlproject_worker;
REVOKE UPDATE (role, active) ON public.workspace_memberships FROM jlproject_worker;
REVOKE ALL ON public.application_actors, public.application_actor_auth_bindings FROM PUBLIC, jlproject_worker;
GRANT SELECT (id, display_name, member_email) ON public.application_actors TO jlproject_worker;

DO $$
BEGIN
  IF has_any_column_privilege('jlproject_worker', 'public.workspace_memberships', 'INSERT, UPDATE')
     OR has_table_privilege('jlproject_worker', 'public.workspace_memberships', 'DELETE, TRUNCATE, TRIGGER')
     OR pg_has_role('jlproject_worker', 'jlproject_identity_executor', 'MEMBER')
     OR pg_has_role('neondb_owner', 'jlproject_identity_executor', 'SET')
     OR has_schema_privilege('jlproject_identity_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Unexpected effective identity-management privileges after restore.';
  END IF;
END;
$$;
