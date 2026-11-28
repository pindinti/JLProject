-- Run only after dependency route dispatch is disabled and revocation is authorized.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;

DO $preflight$
BEGIN
  IF current_user <> 'neondb_owner'
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'SET')
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'USAGE') THEN
    RAISE EXCEPTION 'Unexpected dependency revocation baseline.';
  END IF;
END;
$preflight$;

GRANT jlproject_date_executor TO neondb_owner WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY neondb_owner;
SET LOCAL ROLE jlproject_date_executor;
REVOKE EXECUTE ON FUNCTION public.worker_read_schedule_dependencies(uuid,uuid,uuid,boolean),
  public.worker_read_schedule_dependency_receipt(uuid,uuid,uuid,uuid,bigint,text),
  public.worker_confirm_schedule_dependencies(uuid,uuid,uuid,uuid,bigint,bigint,text,text,jsonb,jsonb) FROM jlproject_worker;
RESET ROLE;
REVOKE jlproject_date_executor FROM neondb_owner GRANTED BY neondb_owner;

DO $postflight$
BEGIN
  IF EXISTS (SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname IN ('worker_read_schedule_dependencies',
        'worker_read_schedule_dependency_receipt', 'worker_confirm_schedule_dependencies')
        AND has_function_privilege('jlproject_worker', p.oid, 'EXECUTE'))
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'SET')
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'USAGE')
     OR NOT has_function_privilege('jlproject_worker',
       'public.clone_schedule_dependencies(uuid,uuid,uuid,uuid,jsonb,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Dependency revocation did not preserve the reviewed privilege boundary.';
  END IF;
END;
$postflight$;

COMMIT;
