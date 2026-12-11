-- Runs against the isolated synthetic restore prepared by recovery-actor-identity.mjs.
DO $$
BEGIN
  IF to_regclass('public.application_actors') IS NULL
     OR to_regclass('public.application_actor_auth_bindings') IS NULL THEN
    RAISE EXCEPTION 'Recovery requires the actor and audited binding tables.';
  END IF;
  IF has_table_privilege('jlproject_worker', 'public.application_actor_auth_bindings', 'SELECT, INSERT, UPDATE, DELETE')
     OR has_any_column_privilege('jlproject_worker', 'public.application_actor_auth_bindings', 'SELECT, INSERT, UPDATE')
     OR has_table_privilege('jlproject_worker', 'public.workspace_memberships', 'INSERT')
     OR has_any_column_privilege('jlproject_worker', 'public.workspace_memberships', 'UPDATE, INSERT')
     OR has_function_privilege('jlproject_worker', 'public.bind_application_actor(uuid,uuid,uuid,text,text)', 'EXECUTE')
     OR has_function_privilege('jlproject_worker', 'public.revoke_application_actor_binding(uuid,uuid,text,text)', 'EXECUTE')
     OR NOT has_function_privilege('jlproject_worker', 'public.resolve_application_actor(uuid)', 'EXECUTE')
     OR has_function_privilege('public', 'public.resolve_application_actor(uuid)', 'EXECUTE')
     OR pg_has_role('jlproject_worker', 'jlproject_identity_executor', 'MEMBER')
     OR has_schema_privilege('jlproject_identity_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Unexpected Worker, PUBLIC or executor privileges.';
  END IF;
END;
$$;

DO $$
DECLARE
  actor_a constant uuid := '00000000-0000-4000-8000-000000000001';
  actor_b constant uuid := '00000000-0000-4000-8000-000000000002';
  actor_c constant uuid := '00000000-0000-4000-8000-000000000003';
  auth_a constant uuid := '10000000-0000-4000-8000-000000000001';
  auth_b constant uuid := '10000000-0000-4000-8000-000000000002';
  auth_c constant uuid := '10000000-0000-4000-8000-000000000003';
  auth_new constant uuid := '10000000-0000-4000-8000-000000000004';
  workspace_a constant uuid := '20000000-0000-4000-8000-000000000001';
  workspace_b constant uuid := '20000000-0000-4000-8000-000000000002';
  membership_a constant uuid := '30000000-0000-4000-8000-000000000001';
  membership_c constant uuid := '30000000-0000-4000-8000-000000000003';
  revoke_c constant uuid := '40000000-0000-4000-8000-000000000002';
  new_actor uuid;
BEGIN
  IF public.resolve_application_actor(actor_a) IS NOT NULL
     OR public.resolve_application_actor(auth_a) IS DISTINCT FROM actor_a
     OR public.bind_application_actor(actor_c, auth_c, gen_random_uuid(), 'synthetic operator', 'unverified') THEN
    RAISE EXCEPTION 'Bootstrap, historical UUID or unverified Auth guard failed.';
  END IF;
  IF public.bind_application_actor(actor_b, auth_a, gen_random_uuid(), 'synthetic operator', 'cross-actor')
     OR public.update_workspace_membership(actor_a, workspace_a, membership_a, 'viewer', NULL) <> 'last_admin'
     OR public.revoke_application_actor_binding(auth_a, gen_random_uuid(), 'synthetic operator', 'sole admin') <> 'last_admin'
     OR public.update_workspace_membership(actor_a, workspace_a, membership_c, NULL, true) <> 'identity_unavailable' THEN
    RAISE EXCEPTION 'Duplicate, last-admin, or unlinked-reactivation guard failed.';
  END IF;
  IF NOT public.bind_application_actor(actor_b, auth_b, gen_random_uuid(), 'synthetic operator', 'verified') THEN
    RAISE EXCEPTION 'Second verified binding failed.';
  END IF;
  IF public.add_workspace_membership(actor_a, workspace_b, auth_b, 'viewer') <> 'added' THEN
    RAISE EXCEPTION 'Cross-workspace enrollment failed.';
  END IF;
  IF public.add_workspace_membership(actor_a, workspace_b, auth_b, 'viewer') <> 'duplicate'
     OR (SELECT count(*) FROM public.application_actors) <> 3
     OR NOT EXISTS (SELECT FROM public.workspace_memberships
       WHERE workspace_id = workspace_b AND auth_user_id = actor_b AND role = 'viewer') THEN
    RAISE EXCEPTION 'Multi-workspace membership failed to reuse the existing actor.';
  END IF;

  UPDATE neon_auth."user" SET "emailVerified" = true WHERE id = auth_c;
  IF NOT public.bind_application_actor(actor_c, auth_c, gen_random_uuid(), 'synthetic operator', 'on demand') THEN
    RAISE EXCEPTION 'On-demand binding failed.';
  END IF;
  IF public.update_workspace_membership(actor_a, workspace_a, membership_c, NULL, true) <> 'updated' THEN
    RAISE EXCEPTION 'Explicit verified reactivation failed.';
  END IF;
  UPDATE neon_auth."user" SET banned = true WHERE id = auth_c;
  IF public.resolve_application_actor(auth_c) IS NOT NULL THEN
    RAISE EXCEPTION 'Banned identity resolved.';
  END IF;
  UPDATE neon_auth."user" SET banned = false WHERE id = auth_c;
  BEGIN
    -- Simulate the provider's row deletion on the local stand-in schema only.
    DELETE FROM neon_auth."user" WHERE id = auth_c;
    RAISE EXCEPTION 'The active FK allowed deletion.';
  EXCEPTION WHEN restrict_violation OR foreign_key_violation THEN NULL;
  END;
  IF public.revoke_application_actor_binding(auth_c, revoke_c, 'synthetic operator', 'account retirement') <> 'revoked' THEN
    RAISE EXCEPTION 'Revocation was not applied.';
  END IF;
  IF public.revoke_application_actor_binding(auth_c, revoke_c, 'synthetic operator', 'account retirement') <> 'revoked'
     OR public.resolve_application_actor(auth_c) IS NOT NULL THEN
    RAISE EXCEPTION 'Revocation, idempotency or fail-closed resolution failed.';
  END IF;
  DELETE FROM neon_auth."user" WHERE id = auth_c;
  IF NOT EXISTS (
    SELECT FROM public.application_actor_auth_bindings
    WHERE auth_user_id = auth_c AND actor_id = actor_c AND revoke_operation_id = revoke_c
  ) OR NOT EXISTS (
    SELECT FROM public.workspace_memberships WHERE id = membership_c AND auth_user_id = actor_c
  ) THEN
    RAISE EXCEPTION 'Provider deletion lost binding or membership attribution.';
  END IF;

  INSERT INTO neon_auth."user" (id, name, email, "emailVerified")
  VALUES (auth_new, 'Synthetic new account', 'new@example.invalid', false);
  IF public.add_workspace_membership(actor_a, workspace_a, auth_new, 'viewer') <> 'added'
     OR public.add_workspace_membership(actor_a, workspace_b, auth_new, 'viewer') <> 'added' THEN
    RAISE EXCEPTION 'Fresh account enrollment failed.';
  END IF;
  SELECT actor_id INTO STRICT new_actor FROM public.application_actor_auth_bindings
    WHERE auth_user_id = auth_new AND bound_by_actor_id = actor_a AND revoked_at IS NULL;
  IF new_actor IN (auth_new, actor_a, actor_b, actor_c)
     OR (SELECT count(*) FROM public.workspace_memberships WHERE auth_user_id = new_actor) <> 2
     OR public.resolve_application_actor(auth_new) IS NOT NULL THEN
    RAISE EXCEPTION 'Fresh account was duplicated, reused an existing actor, or resolved before verification.';
  END IF;
END;
$$;
