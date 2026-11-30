BEGIN;
SET LOCAL search_path = public, pg_catalog;
-- Nirnay AI — Supabase-Ready PostgreSQL Schema
-- Covers: profiles, decisions, documents, agent_runs, decision_reports, approvals, tasks, audit_logs

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profiles
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL, 
  organization_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'Decision Lead',
  default_theme TEXT NOT NULL DEFAULT 'dark' CHECK (default_theme IN ('dark', 'light')),
  preferred_category TEXT NOT NULL DEFAULT 'manufacturing',
  enable_auto_revision BOOLEAN NOT NULL DEFAULT TRUE,
  criteria_weights JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Documents (Knowledge Base)
CREATE TABLE IF NOT EXISTS documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  file_type TEXT NOT NULL CHECK (file_type IN ('pdf', 'csv', 'txt')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  summary TEXT NOT NULL DEFAULT '',
  extracted_text TEXT NOT NULL DEFAULT '',
  preview_lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  row_count INTEGER,
  page_count INTEGER,
  is_illustrative_sample BOOLEAN NOT NULL DEFAULT FALSE,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Decisions
CREATE TABLE IF NOT EXISTS decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  objectives TEXT NOT NULL,
  budget_constraint TEXT NOT NULL,
  timeline_constraint TEXT NOT NULL,
  available_resources TEXT NOT NULL,
  document_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_illustrative_sample BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN ('draft', 'analyzing', 'pending_approval', 'approved', 'rejected', 'revision_requested', 'failed')
  ),
  current_cycle INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Agent Runs
CREATE TABLE IF NOT EXISTS agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id UUID NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  agent_role TEXT NOT NULL CHECK (
    agent_role IN ('orchestrator', 'research', 'reasoning', 'risk', 'planning', 'verification')
  ),
  cycle INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER,
  summary TEXT NOT NULL DEFAULT '',
  structured_output JSONB,
  error TEXT
);

-- 5. Decision Reports
CREATE TABLE IF NOT EXISTS decision_reports (
  decision_id UUID PRIMARY KEY REFERENCES decisions(id) ON DELETE CASCADE,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  executive_summary TEXT NOT NULL,
  problem_definition TEXT NOT NULL,
  available_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  assumptions JSONB NOT NULL DEFAULT '[]'::jsonb,
  alternatives JSONB NOT NULL DEFAULT '[]'::jsonb,
  criteria_weights JSONB NOT NULL DEFAULT '[]'::jsonb,
  risks JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_option_id TEXT NOT NULL,
  recommended_option_name TEXT NOT NULL,
  recommendation_rationale TEXT NOT NULL,
  roadmap_milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  proposed_tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  success_metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_findings JSONB NOT NULL,
  missing_information JSONB NOT NULL DEFAULT '[]'::jsonb,
  scoring_methodology_note TEXT NOT NULL
);

-- 6. Approvals (Human-in-the-Loop)
CREATE TABLE IF NOT EXISTS approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id UUID NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'revision_requested')),
  reviewer_name TEXT NOT NULL,
  reviewer_role TEXT NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Tasks (Action Center)
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id UUID NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  decision_title TEXT NOT NULL,
  phase TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'completed')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  due_date DATE NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  dependencies JSONB NOT NULL DEFAULT '[]'::jsonb,
  assignee TEXT NOT NULL DEFAULT 'Operations Lead',
  execution_boundary TEXT NOT NULL DEFAULT 'internal_tracking' CHECK (
    execution_boundary IN ('internal_tracking', 'external_manual_action')
  ),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (
    entity_type IN ('decision', 'document', 'approval', 'task', 'profile', 'system')
  ),
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_documents_user_id ON documents(user_id);
CREATE INDEX IF NOT EXISTS idx_decisions_user_id ON decisions(user_id);
CREATE INDEX IF NOT EXISTS idx_decisions_status ON decisions(status);
CREATE UNIQUE INDEX IF NOT EXISTS agent_runs_decision_role_cycle_key ON agent_runs(decision_id, agent_role, cycle);
CREATE INDEX IF NOT EXISTS idx_agent_runs_decision_id ON agent_runs(decision_id);
CREATE INDEX IF NOT EXISTS idx_approvals_decision_id ON approvals(decision_id);
CREATE INDEX IF NOT EXISTS idx_tasks_decision_id ON tasks(decision_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- Enable Row Level Security
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE decision_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- RLS Policies (user-scoped access via auth.uid())

-- 1. Profiles
DROP POLICY IF EXISTS profiles_owner_select ON profiles;
CREATE POLICY profiles_owner_select ON profiles
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS profiles_owner_insert ON profiles;
CREATE POLICY profiles_owner_insert ON profiles
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS profiles_owner_update ON profiles;
CREATE POLICY profiles_owner_update ON profiles
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Documents
DROP POLICY IF EXISTS documents_owner_select ON documents;
CREATE POLICY documents_owner_select ON documents
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS documents_owner_insert ON documents;

DROP POLICY IF EXISTS documents_owner_delete ON documents;
CREATE POLICY documents_owner_delete ON documents
  FOR DELETE
  USING (auth.uid() = user_id);

-- 3. Decisions
DROP POLICY IF EXISTS decisions_owner_select ON decisions;
CREATE POLICY decisions_owner_select ON decisions
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS decisions_owner_insert ON decisions;

DROP POLICY IF EXISTS decisions_owner_update ON decisions;

DROP POLICY IF EXISTS decisions_owner_delete ON decisions;
CREATE POLICY decisions_owner_delete ON decisions
  FOR DELETE
  USING (auth.uid() = user_id);

-- 4. Agent Runs (Immutable system records: SELECT only for decision owner; writes restricted to trusted backend)
DROP POLICY IF EXISTS agent_runs_owner_select ON agent_runs;
CREATE POLICY agent_runs_owner_select ON agent_runs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = agent_runs.decision_id AND d.user_id = auth.uid()
    )
  );

-- 5. Decision Reports (AI dossiers: SELECT only for decision owner; writes restricted to trusted backend)
DROP POLICY IF EXISTS decision_reports_owner_select ON decision_reports;
CREATE POLICY decision_reports_owner_select ON decision_reports
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = decision_reports.decision_id AND d.user_id = auth.uid()
    )
  );

-- 6. Approvals (Human-in-the-loop: SELECT only for clients; written exclusively via record_approval_and_generate_tasks RPC)
DROP POLICY IF EXISTS approvals_owner_select ON approvals;
CREATE POLICY approvals_owner_select ON approvals
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = approvals.decision_id AND d.user_id = auth.uid()
    )
  );

-- 7. Tasks (Action Center)
DROP POLICY IF EXISTS tasks_owner_select ON tasks;
CREATE POLICY tasks_owner_select ON tasks
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = tasks.decision_id AND d.user_id = auth.uid() AND d.status = 'approved'
    )
  );

DROP POLICY IF EXISTS tasks_owner_insert ON tasks;
CREATE POLICY tasks_owner_insert ON tasks
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = tasks.decision_id AND d.user_id = auth.uid() AND d.status = 'approved'
    )
  );

DROP POLICY IF EXISTS tasks_owner_update ON tasks;
CREATE POLICY tasks_owner_update ON tasks
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = tasks.decision_id AND d.user_id = auth.uid() AND d.status = 'approved'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = tasks.decision_id AND d.user_id = auth.uid() AND d.status = 'approved'
    )
  );

DROP POLICY IF EXISTS tasks_owner_delete ON tasks;
CREATE POLICY tasks_owner_delete ON tasks
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM decisions d
      WHERE d.id = tasks.decision_id AND d.user_id = auth.uid() AND d.status = 'approved'
    )
  );

-- 8. Audit Logs (Immutable audit log: SELECT only for users; writes restricted to trusted backend)
DROP POLICY IF EXISTS audit_logs_owner_select ON audit_logs;
CREATE POLICY audit_logs_owner_select ON audit_logs
  FOR SELECT
  USING (auth.uid() = user_id);

-- 9. Atomic Approval & Task Generation Stored Procedure
-- SECURITY DEFINER with fixed search_path = public, pg_temp prevents search_path hijacking
CREATE OR REPLACE FUNCTION record_approval_and_generate_tasks(
  p_decision_id UUID,
  p_action TEXT,
  p_reviewer_name TEXT,
  p_reviewer_role TEXT,
  p_comment TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_decision RECORD;
  v_report RECORD;
  v_approval_id UUID := gen_random_uuid();
  v_tasks_json JSONB;
  v_task JSONB;
  v_task_count INT := 0;
  v_cumulative_days INT := 0;
  v_due_date DATE;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF p_action NOT IN ('approved', 'rejected', 'revision_requested') THEN
    RAISE EXCEPTION 'Invalid action "%". Allowed values: approved, rejected, revision_requested', p_action
      USING ERRCODE = '22023';
  END IF;

  IF p_comment IS NULL OR length(btrim(p_comment)) NOT BETWEEN 1 AND 1500 THEN
    RAISE EXCEPTION 'A reviewer comment is required' USING ERRCODE = '22023';
  END IF;
  p_reviewer_name := coalesce(nullif(auth.jwt()->>'email', ''), v_user_id::text);
  p_reviewer_role := 'Decision owner';

  -- Strictly lock and fetch decision owned by authenticated caller
  SELECT * INTO v_decision
  FROM decisions
  WHERE id = p_decision_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Decision not found or unauthorized' USING ERRCODE = 'P0002';
  END IF;

  IF v_decision.status != 'pending_approval' THEN
    RAISE EXCEPTION 'Invalid status transition from "%" to "%"', v_decision.status, p_action USING ERRCODE = '23514';
  END IF;

  -- Fetch decision report
  SELECT * INTO v_report
  FROM decision_reports
  WHERE decision_id = p_decision_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Decision report not found' USING ERRCODE = 'P0002';
  END IF;

  -- Insert Approval record
  INSERT INTO approvals (id, decision_id, action, reviewer_name, reviewer_role, comment, created_at)
  VALUES (v_approval_id, p_decision_id, p_action, p_reviewer_name, p_reviewer_role, p_comment, v_now);

  -- Update decision status
  UPDATE decisions
  SET status = p_action, updated_at = v_now
  WHERE id = p_decision_id;

  -- Append audit log
  INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, actor, details, created_at)
  VALUES (
    gen_random_uuid(),
    v_user_id,
    'approval',
    v_approval_id::text,
    'DECISION_' || UPPER(p_action),
    p_reviewer_name,
    p_action || ' "' || v_decision.title || '": ' || p_comment,
    v_now
  );

  -- If approved, generate tasks idempotently
  IF p_action = 'approved' THEN
    IF NOT EXISTS (SELECT 1 FROM tasks WHERE decision_id = p_decision_id) THEN
      v_tasks_json := v_report.proposed_tasks;
      IF jsonb_typeof(v_tasks_json) = 'array' THEN
        FOR v_task IN SELECT * FROM jsonb_array_elements(v_tasks_json)
        LOOP
          v_cumulative_days := v_cumulative_days + GREATEST(1, COALESCE((v_task->>'durationDays')::int, 7));
          v_due_date := (v_now + (v_cumulative_days || ' days')::interval)::date;

          INSERT INTO tasks (
            id,
            decision_id,
            decision_title,
            phase,
            title,
            description,
            status,
            priority,
            due_date,
            progress,
            dependencies,
            assignee,
            execution_boundary,
            notes,
            created_at,
            updated_at
          ) VALUES (
            gen_random_uuid(),
            p_decision_id,
            v_decision.title,
            COALESCE(v_task->>'phase', 'Execution'),
            COALESCE(v_task->>'title', 'Action Task'),
            COALESCE(v_task->>'description', ''),
            'todo',
            CASE WHEN v_task->>'priority' IN ('low', 'medium', 'high', 'critical') THEN v_task->>'priority' ELSE 'medium' END,
            v_due_date,
            0,
            COALESCE(v_task->'dependencies', '[]'::jsonb),
            COALESCE(v_task->>'ownerRole', 'Operations Lead'),
            'internal_tracking',
            CASE WHEN v_task->>'deliverable' IS NOT NULL THEN 'Expected deliverable: ' || (v_task->>'deliverable') ELSE '' END,
            v_now,
            v_now
          );
          v_task_count := v_task_count + 1;
        END LOOP;

        IF v_task_count > 0 THEN
          INSERT INTO audit_logs (id, user_id, entity_type, entity_id, action, actor, details, created_at)
          VALUES (
            gen_random_uuid(),
            v_user_id,
            'task',
            p_decision_id::text,
            'TASKS_GENERATED',
            p_reviewer_name,
            'Generated ' || v_task_count || ' implementation tasks in Action Center for "' || v_decision.title || '".',
            v_now
          );
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'decisionId', p_decision_id,
    'action', p_action,
    'approvalId', v_approval_id,
    'generatedTasksCount', v_task_count
  );
END;
$$;

-- Revoke execute from PUBLIC and grant strictly to authenticated users
REVOKE ALL ON FUNCTION record_approval_and_generate_tasks(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_approval_and_generate_tasks(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- RLS governs rows; explicit grants also remove independent table privileges.
REVOKE ALL PRIVILEGES ON profiles, documents, decisions, agent_runs, decision_reports,
  approvals, tasks, audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON profiles, documents, decisions, agent_runs, decision_reports,
  approvals, tasks, audit_logs TO authenticated;
GRANT INSERT, UPDATE ON profiles TO authenticated;
GRANT DELETE ON documents, decisions TO authenticated;
GRANT INSERT, UPDATE, DELETE ON tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON profiles, documents, decisions, agent_runs,
  decision_reports, approvals, tasks, audit_logs TO service_role;

-- A revision starts with fresh artifacts. A retry resumes completed steps.
CREATE OR REPLACE FUNCTION public.begin_decision_analysis(p_owner uuid, p_decision_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE previous_status text;
BEGIN
  SELECT status INTO STRICT previous_status FROM public.decisions
    WHERE user_id = p_owner AND id = p_decision_id FOR UPDATE;
  IF previous_status NOT IN ('draft','failed','revision_requested','analyzing') THEN
    RAISE EXCEPTION 'Decision cannot enter analysis' USING ERRCODE = '23514';
  END IF;
  IF previous_status = 'revision_requested' THEN
    DELETE FROM public.agent_runs WHERE decision_id = p_decision_id;
    DELETE FROM public.decision_reports WHERE decision_id = p_decision_id;
  END IF;
  UPDATE public.decisions SET status='analyzing', current_cycle=1, last_error=NULL, updated_at=now()
    WHERE user_id=p_owner AND id=p_decision_id;
END;
$$;
REVOKE ALL ON FUNCTION public.begin_decision_analysis(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_decision_analysis(uuid,uuid) TO service_role;

COMMIT;
