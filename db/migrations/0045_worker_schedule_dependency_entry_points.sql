BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;

DO $preflight$
BEGIN
  IF current_user <> 'neondb_owner'
     OR to_regprocedure('public.clone_schedule_dependencies(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb)') IS NULL
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'SET')
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'USAGE')
     OR has_schema_privilege('jlproject_date_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'Unexpected dependency activation baseline.';
  END IF;
END;
$preflight$;

GRANT jlproject_date_executor TO neondb_owner WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY neondb_owner;
GRANT CREATE ON SCHEMA public TO jlproject_date_executor;
SET LOCAL ROLE jlproject_date_executor;

CREATE FUNCTION public.worker_read_schedule_dependencies(uuid,uuid,uuid,boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
RETURN public.read_schedule_dependencies($1,$2,$3,$4);

CREATE FUNCTION public.worker_read_schedule_dependency_receipt(uuid,uuid,uuid,uuid,bigint,text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
RETURN public.read_schedule_dependency_receipt($1,$2,$3,$4,$5,$6);

-- The trusted Worker supplies the verified actor and recomputed manifest.
CREATE FUNCTION public.worker_confirm_schedule_dependencies(uuid,uuid,uuid,uuid,bigint,bigint,text,text,jsonb,jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
RETURN public.confirm_schedule_dependencies($1,$2,$3,$4,$5,$6,$7,$8,$9,$10);

REVOKE ALL ON FUNCTION public.worker_read_schedule_dependencies(uuid,uuid,uuid,boolean),
  public.worker_read_schedule_dependency_receipt(uuid,uuid,uuid,uuid,bigint,text),
  public.worker_confirm_schedule_dependencies(uuid,uuid,uuid,uuid,bigint,bigint,text,text,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.worker_read_schedule_dependencies(uuid,uuid,uuid,boolean),
  public.worker_read_schedule_dependency_receipt(uuid,uuid,uuid,uuid,bigint,text),
  public.worker_confirm_schedule_dependencies(uuid,uuid,uuid,uuid,bigint,bigint,text,text,jsonb,jsonb) TO jlproject_worker;

RESET ROLE;
REVOKE CREATE ON SCHEMA public FROM jlproject_date_executor;
REVOKE jlproject_date_executor FROM neondb_owner GRANTED BY neondb_owner;

DO $postflight$
DECLARE
  v_executor oid := 'jlproject_date_executor'::regrole;
  v_worker oid := 'jlproject_worker'::regrole;
  v_private regprocedure;
  v_wrapper regprocedure;
  v_signature text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'read_schedule_dependencies(uuid,uuid,uuid,boolean)',
    'read_schedule_dependency_receipt(uuid,uuid,uuid,uuid,bigint,text)',
    'confirm_schedule_dependencies(uuid,uuid,uuid,uuid,bigint,bigint,text,text,jsonb,jsonb)'
  ] LOOP
    v_private := ('public.' || v_signature)::regprocedure;
    v_wrapper := ('public.worker_' || v_signature)::regprocedure;
    IF NOT EXISTS (SELECT 1 FROM pg_proc AS wrapper JOIN pg_proc AS private ON private.oid = v_private
        WHERE wrapper.oid = v_wrapper AND wrapper.proowner = v_executor AND private.proowner = v_executor
          AND wrapper.prosecdef AND private.prosecdef AND wrapper.provolatile = private.provolatile
          AND wrapper.prorettype = 'jsonb'::regtype AND private.prorettype = wrapper.prorettype
          AND wrapper.proconfig = ARRAY['search_path=pg_catalog, pg_temp']
          AND private.proconfig = wrapper.proconfig)
       OR NOT has_function_privilege(v_worker, v_wrapper, 'EXECUTE')
       OR has_function_privilege(v_worker, v_private, 'EXECUTE')
       OR EXISTS (SELECT 1 FROM pg_proc AS routine
         CROSS JOIN LATERAL aclexplode(coalesce(routine.proacl, acldefault('f', routine.proowner))) AS acl
         WHERE routine.oid IN (v_private, v_wrapper)
           AND acl.grantee <> v_executor
           AND (routine.oid = v_private OR acl.grantee <> v_worker OR acl.is_grantable)) THEN
      RAISE EXCEPTION 'Unexpected execution boundary for %.', v_signature;
    END IF;
  END LOOP;

  IF (SELECT rolcanlogin FROM pg_roles WHERE oid = v_executor)
     OR pg_has_role(v_worker, v_executor, 'MEMBER')
     OR pg_has_role('neondb_owner', v_executor, 'SET')
     OR pg_has_role('neondb_owner', v_executor, 'USAGE')
     OR has_schema_privilege(v_executor, 'public', 'CREATE')
     OR has_any_column_privilege(v_worker, 'public.product_schedule_dependencies', 'SELECT, INSERT, UPDATE, REFERENCES')
     OR has_table_privilege(v_worker, 'public.product_schedule_dependencies', 'DELETE, TRUNCATE, TRIGGER, MAINTAIN')
     OR has_function_privilege(v_worker,
       'public.write_reviewed_activity_planning(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,date,date,integer,bigint,text,bigint)', 'EXECUTE')
     OR has_function_privilege(v_worker,
       'public.write_reviewed_stage_dates(uuid,uuid,uuid,uuid,uuid,uuid,date,date,text,bigint)', 'EXECUTE')
     OR has_table_privilege(v_worker, 'public.initial_schedule_revisions', 'UPDATE, DELETE') THEN
    RAISE EXCEPTION 'Unexpected dependency activation privilege.';
  END IF;
END;
$postflight$;

COMMIT;
