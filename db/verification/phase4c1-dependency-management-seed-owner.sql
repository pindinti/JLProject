-- Create the reproducible Phase 4C.1 browser fixture on one verified disposable child.
-- Neon Auth identities must be created through Neon Auth; this script only assigns workspace roles.
\set ON_ERROR_STOP on

SELECT set_config('jlproject.phase4c1.branch_id', :'phase4c1_branch_id', false) AS branch_setting,
       set_config('jlproject.phase4c1.admin_id', :'phase4c1_admin_id', false) AS admin_id_setting,
       set_config('jlproject.phase4c1.viewer_id', :'phase4c1_viewer_id', false) AS viewer_id_setting,
       set_config('jlproject.phase4c1.admin_email', :'phase4c1_admin_email', false) AS admin_email_setting,
       set_config('jlproject.phase4c1.viewer_email', :'phase4c1_viewer_email', false) AS viewer_email_setting,
       set_config('jlproject.phase4b5.disposable_child_verified', :'phase4c1_child_verified', false) AS child_verified_setting
\gset

DO $preflight$
DECLARE
  v_branch text := current_setting('jlproject.phase4c1.branch_id');
  v_admin uuid;
  v_viewer uuid;
  v_admin_email text := current_setting('jlproject.phase4c1.admin_email');
  v_viewer_email text := current_setting('jlproject.phase4c1.viewer_email');
BEGIN
  IF current_database() <> 'neondb' OR current_user <> 'neondb_owner'
     OR v_branch !~ '^br-[a-z0-9-]+$'
     OR current_setting('jlproject.phase4b5.disposable_child_verified', true) IS DISTINCT FROM 'true'
     OR to_regclass('public.product_schedule_dependencies') IS NULL
     OR to_regclass('public.initial_schedule_revisions') IS NULL
     OR pg_has_role('neondb_owner', 'jlproject_date_executor', 'SET') THEN
    RAISE EXCEPTION 'Phase 4C.1 fixture requires the verified disposable child owner and installed dependency schema.';
  END IF;

  v_admin := current_setting('jlproject.phase4c1.admin_id')::uuid;
  v_viewer := current_setting('jlproject.phase4c1.viewer_id')::uuid;
  IF v_admin = v_viewer OR v_admin_email = v_viewer_email
     OR NOT EXISTS (SELECT 1 FROM neon_auth."user" WHERE id = v_admin AND lower(email) = lower(v_admin_email))
     OR NOT EXISTS (SELECT 1 FROM neon_auth."user" WHERE id = v_viewer AND lower(email) = lower(v_viewer_email)) THEN
    RAISE EXCEPTION 'Distinct provider-created admin and viewer identities must match their supplied emails.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.workspaces WHERE name = 'Ensaio sintético de dependências 4C.1') THEN
    RAISE EXCEPTION 'The Phase 4C.1 fixture already exists on this branch; do not seed it twice.';
  END IF;
END;
$preflight$;

SELECT md5('jlproject.phase4c1.ui.workspace:' || :'phase4c1_branch_id')::uuid AS workspace_id,
       md5('jlproject.phase4c1.ui.product:' || :'phase4c1_branch_id')::uuid AS product_id,
       md5('jlproject.phase4c1.ui.discipline.structure:' || :'phase4c1_branch_id')::uuid AS structure_id,
       md5('jlproject.phase4c1.ui.discipline.installations:' || :'phase4c1_branch_id')::uuid AS installations_id,
       md5('jlproject.phase4c1.ui.definition.project:' || :'phase4c1_branch_id')::uuid AS project_definition_id,
       md5('jlproject.phase4c1.ui.definition.execution:' || :'phase4c1_branch_id')::uuid AS execution_definition_id,
       md5('jlproject.phase4c1.ui.stage.structure.project:' || :'phase4c1_branch_id')::uuid AS structure_project_id,
       md5('jlproject.phase4c1.ui.stage.installations.project:' || :'phase4c1_branch_id')::uuid AS installations_project_id,
       md5('jlproject.phase4c1.ui.stage.structure.execution:' || :'phase4c1_branch_id')::uuid AS structure_execution_id,
       md5('jlproject.phase4c1.ui.stage.installations.execution:' || :'phase4c1_branch_id')::uuid AS installations_execution_id,
       md5('jlproject.phase4c1.ui.activity.structure.project.review:' || :'phase4c1_branch_id')::uuid AS structure_project_review_id,
       md5('jlproject.phase4c1.ui.activity.installations.project.review:' || :'phase4c1_branch_id')::uuid AS installations_project_review_id,
       md5('jlproject.phase4c1.ui.activity.structure.execution.analysis:' || :'phase4c1_branch_id')::uuid AS structure_execution_analysis_id,
       md5('jlproject.phase4c1.ui.activity.installations.execution.analysis:' || :'phase4c1_branch_id')::uuid AS installations_execution_analysis_id,
       md5('jlproject.phase4c1.ui.setup_operation:' || :'phase4c1_branch_id')::uuid AS operation_id
\gset

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '2min';
CREATE TEMP TABLE phase4c1_r00_baseline ON COMMIT DROP AS
SELECT count(*)::bigint AS row_count,
       md5(COALESCE(string_agg(to_jsonb(revision)::text, E'\n' ORDER BY revision.id), '')) AS fingerprint
FROM public.initial_schedule_revisions AS revision;

SELECT set_config('jlproject.schedule_actor_id', :'phase4c1_admin_id', true) AS actor_setting,
       set_config('jlproject.schedule_operation_id', :'operation_id', true) AS operation_setting,
       set_config('jlproject.schedule_operation_type', 'product_created', true) AS type_setting,
       set_config('jlproject.schedule_justification', 'Synthetic Phase 4C.1 dependency UI fixture', true) AS reason_setting,
       set_config('jlproject.phase4c1.workspace_id', :'workspace_id', true) AS workspace_setting,
       set_config('jlproject.phase4c1.product_id', :'product_id', true) AS product_setting
\gset

INSERT INTO public.workspaces (id, name)
VALUES (:'workspace_id', 'Ensaio sintético de dependências 4C.1');

INSERT INTO public.workspace_memberships (workspace_id, auth_user_id, role, active)
VALUES (:'workspace_id', :'phase4c1_admin_id', 'admin', true),
       (:'workspace_id', :'phase4c1_viewer_id', 'viewer', true);

INSERT INTO public.products (id, workspace_id, name, created_by, updated_by)
VALUES (:'product_id', :'workspace_id', 'Ensaio 4C.1 - Dependências', :'phase4c1_admin_id', :'phase4c1_admin_id');

INSERT INTO public.product_disciplines (id, workspace_id, product_id, name, short_code, color,
  display_order, created_by, updated_by)
VALUES (:'structure_id', :'workspace_id', :'product_id', 'Estrutura', 'EST', '#426A8C', 0, :'phase4c1_admin_id', :'phase4c1_admin_id'),
       (:'installations_id', :'workspace_id', :'product_id', 'Instalações', 'INS', '#7C6A52', 1, :'phase4c1_admin_id', :'phase4c1_admin_id');

INSERT INTO public.stage_definitions (id, workspace_id, code, color)
VALUES (:'project_definition_id', :'workspace_id', 'PROJ', '#426A8C'),
       (:'execution_definition_id', :'workspace_id', 'EXEC', '#7C6A52');

INSERT INTO public.discipline_stages (id, workspace_id, product_id, discipline_id, definition_id,
  display_name, display_order, created_by, updated_by, planned_start, planned_end)
VALUES (:'structure_project_id', :'workspace_id', :'product_id', :'structure_id', :'project_definition_id', 'Projeto', 0, :'phase4c1_admin_id', :'phase4c1_admin_id', NULL, NULL),
       (:'installations_project_id', :'workspace_id', :'product_id', :'installations_id', :'project_definition_id', 'Projeto', 0, :'phase4c1_admin_id', :'phase4c1_admin_id', NULL, NULL),
       (:'structure_execution_id', :'workspace_id', :'product_id', :'structure_id', :'execution_definition_id', 'Execução', 1, :'phase4c1_admin_id', :'phase4c1_admin_id', NULL, NULL),
       (:'installations_execution_id', :'workspace_id', :'product_id', :'installations_id', :'execution_definition_id', 'Execução', 1, :'phase4c1_admin_id', :'phase4c1_admin_id', NULL, NULL);

INSERT INTO public.stage_activities (id, workspace_id, product_id, discipline_id, stage_id,
  name, planned_start, planned_end, display_order, created_by, updated_by)
VALUES (:'structure_project_review_id', :'workspace_id', :'product_id', :'structure_id', :'structure_project_id', 'Revisão', DATE '2026-11-10', DATE '2026-11-12', 0, :'phase4c1_admin_id', :'phase4c1_admin_id'),
       (:'installations_project_review_id', :'workspace_id', :'product_id', :'installations_id', :'installations_project_id', 'Revisão', DATE '2026-11-13', DATE '2026-11-17', 0, :'phase4c1_admin_id', :'phase4c1_admin_id'),
       (:'structure_execution_analysis_id', :'workspace_id', :'product_id', :'structure_id', :'structure_execution_id', 'Análise', DATE '2026-11-12', DATE '2026-11-12', 0, :'phase4c1_admin_id', :'phase4c1_admin_id'),
       (:'installations_execution_analysis_id', :'workspace_id', :'product_id', :'installations_id', :'installations_execution_id', 'Análise', DATE '2026-11-10', DATE '2026-11-10', 0, :'phase4c1_admin_id', :'phase4c1_admin_id');

DO $postflight$
DECLARE
  v_workspace uuid := current_setting('jlproject.phase4c1.workspace_id')::uuid;
  v_product uuid := current_setting('jlproject.phase4c1.product_id')::uuid;
  v_baseline record;
  v_after record;
BEGIN
  SELECT row_count, fingerprint INTO STRICT v_baseline FROM phase4c1_r00_baseline;
  SELECT count(*)::bigint AS row_count,
         md5(COALESCE(string_agg(to_jsonb(revision)::text, E'\n' ORDER BY revision.id), '')) AS fingerprint
    INTO v_after
    FROM public.initial_schedule_revisions AS revision;
  IF v_after.row_count <> v_baseline.row_count OR v_after.fingerprint IS DISTINCT FROM v_baseline.fingerprint
     OR EXISTS (SELECT 1 FROM public.initial_schedule_revisions WHERE workspace_id = v_workspace)
     OR (SELECT count(*) FROM public.workspace_memberships WHERE workspace_id = v_workspace AND active) <> 2
     OR (SELECT count(*) FROM public.products WHERE workspace_id = v_workspace AND id = v_product AND active) <> 1
     OR (SELECT count(*) FROM public.product_disciplines WHERE workspace_id = v_workspace AND product_id = v_product) <> 2
     OR (SELECT count(*) FROM public.discipline_stages WHERE workspace_id = v_workspace AND product_id = v_product
         AND planned_start IS NULL AND planned_end IS NULL) <> 4
     OR (SELECT count(*) FROM public.stage_activities WHERE workspace_id = v_workspace AND product_id = v_product) <> 4
     OR EXISTS (SELECT 1 FROM public.product_schedule_dependencies WHERE workspace_id = v_workspace AND product_id = v_product) THEN
    RAISE EXCEPTION 'Phase 4C.1 fixture or immutable R00 postflight failed.';
  END IF;
END;
$postflight$;

COMMIT;
\echo Phase 4C.1 synthetic workspace and schedule fixture committed; historical R00 snapshots are unchanged.
