import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import type {
  ActionTask,
  AgentRunRecord,
  ApprovalRecord,
  AuditLogEntry,
  DashboardMetrics,
  DecisionRecord,
  DecisionReport,
  KnowledgeDocument,
  UserProfile,
} from '../../src/types/nirnay.js';
import { dashboardMetrics, type DataRepository, type WorkspaceExport } from './repository.js';
import { DEFAULT_PROFILE, ILLUSTRATIVE_DOCUMENTS } from './seedData.js';

export class SupabaseRepository implements DataRepository {
  private client: SupabaseClient;
  private adminClient: SupabaseClient;
  private userId: string;

  constructor(
    supabaseUrl: string,
    supabaseAnonKey: string,
    userAccessToken?: string,
    userId?: string,
    supabaseSecretKey?: string
  ) {
    this.userId = userId || '';
    this.client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: userAccessToken
        ? {
            headers: {
              Authorization: `Bearer ${userAccessToken}`,
            },
          }
        : undefined,
    });

    const secretKey = supabaseSecretKey || process.env.SUPABASE_SECRET_KEY?.trim();
    if (!secretKey || !userId || !userAccessToken) throw new Error('Authenticated repository configuration is incomplete.');
    {
      this.adminClient = createClient(supabaseUrl, secretKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    }
  }

  async getProfile(): Promise<UserProfile> {
    if (!this.userId) {
      return { ...DEFAULT_PROFILE };
    }

    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('user_id', this.userId)
      .maybeSingle();

    if (error) {
      throw new Error('Workspace profile could not be read.');
    }

    if (!data) {
      // Auto-initialize profile for new user
      const initial: UserProfile = {
        id: this.userId,
        fullName: 'Operations & Strategy Lead',
        organizationName: 'Precision Engineering MSME',
        role: 'Decision Lead',
        defaultTheme: 'dark',
        preferredCategory: 'manufacturing',
        enableAutoRevision: true,
        criteriaWeights: [...DEFAULT_PROFILE.criteriaWeights],
      };

      const { data: created, error: createError } = await this.client.from('profiles').upsert({
        user_id: this.userId,
        full_name: initial.fullName,
        organization_name: initial.organizationName,
        role: initial.role,
        default_theme: initial.defaultTheme,
        preferred_category: initial.preferredCategory,
        enable_auto_revision: initial.enableAutoRevision,
        criteria_weights: initial.criteriaWeights,
      }, { onConflict: 'user_id', ignoreDuplicates: true }).select('id').maybeSingle();
      if (createError) throw new Error('Profile initialization failed.');
      if (!created) return this.getProfile();
      for (const doc of ILLUSTRATIVE_DOCUMENTS) {
        await this.createDocument({ ...doc, id: randomUUID() });
      }
      return { ...initial, id: created.id };
    }

    return {
      id: data.id,
      fullName: data.full_name,
      organizationName: data.organization_name,
      role: data.role,
      defaultTheme: data.default_theme,
      preferredCategory: data.preferred_category,
      enableAutoRevision: data.enable_auto_revision,
      criteriaWeights: data.criteria_weights || DEFAULT_PROFILE.criteriaWeights,
    };
  }

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    const current = await this.getProfile();
    const updated: UserProfile = { ...current, ...patch };

    const { error } = await this.client
      .from('profiles')
      .update({
        full_name: updated.fullName,
        organization_name: updated.organizationName,
        role: updated.role,
        default_theme: updated.defaultTheme,
        preferred_category: updated.preferredCategory,
        enable_auto_revision: updated.enableAutoRevision,
        criteria_weights: updated.criteriaWeights,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', this.userId);

    if (error) {
      throw new Error(`Failed to update profile: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'profile',
      entityId: this.userId,
      action: 'PROFILE_UPDATED',
      actor: updated.fullName,
      details: 'Updated workspace profile and decision criteria weights in Supabase.',
    });

    return updated;
  }

  async listDocuments(): Promise<KnowledgeDocument[]> {
    const { data, error } = await this.client
      .from('documents')
      .select('*')
      .order('uploaded_at', { ascending: false });

    if (error) {
      throw new Error('Workspace query failed (listDocuments).');
    }


    return (data || []).map((d) => ({
      id: d.id,
      name: d.name,
      fileType: d.file_type,
      sizeBytes: d.size_bytes,
      uploadedAt: d.uploaded_at,
      summary: d.summary,
      extractedText: d.extracted_text,
      previewLines: d.preview_lines || [],
      rowCount: d.row_count,
      pageCount: d.page_count,
      isIllustrativeSample: d.is_illustrative_sample,
      tags: d.tags || [],
    }));
  }

  async getDocument(id: string): Promise<KnowledgeDocument | undefined> {
    const { data, error } = await this.client
      .from('documents')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return undefined;

    return {
      id: data.id,
      name: data.name,
      fileType: data.file_type,
      sizeBytes: data.size_bytes,
      uploadedAt: data.uploaded_at,
      summary: data.summary,
      extractedText: data.extracted_text,
      previewLines: data.preview_lines || [],
      rowCount: data.row_count,
      pageCount: data.page_count,
      isIllustrativeSample: data.is_illustrative_sample,
      tags: data.tags || [],
    };
  }

  async createDocument(doc: KnowledgeDocument): Promise<KnowledgeDocument> {
    const { error } = await this.adminClient.from('documents').insert({
      id: doc.id.includes('-') && doc.id.length === 36 ? doc.id : randomUUID(),
      user_id: this.userId,
      name: doc.name,
      file_type: doc.fileType,
      size_bytes: doc.sizeBytes,
      summary: doc.summary,
      extracted_text: doc.extractedText,
      preview_lines: doc.previewLines,
      row_count: doc.rowCount,
      page_count: doc.pageCount,
      is_illustrative_sample: Boolean(doc.isIllustrativeSample),
      tags: doc.tags,
      uploaded_at: doc.uploadedAt || new Date().toISOString(),
    });

    if (error) {
      throw new Error(`Failed to create document in Supabase: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'document',
      entityId: doc.id,
      action: 'DOCUMENT_UPLOADED',
      actor: (await this.getProfile()).fullName,
      details: `Added ${doc.fileType.toUpperCase()} document "${doc.name}" to Supabase.`,
    });

    return doc;
  }

  async deleteDocument(id: string): Promise<boolean> {
    const doc = await this.getDocument(id);
    if (!doc) return false;

    const { error } = await this.client.from('documents').delete().eq('id', id);
    if (error) {
      throw new Error(`Failed to delete document: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'document',
      entityId: id,
      action: 'DOCUMENT_DELETED',
      actor: (await this.getProfile()).fullName,
      details: `Removed document "${doc.name}" from Supabase Knowledge Base.`,
    });

    return true;
  }

  async listDecisions(): Promise<DecisionRecord[]> {
    const { data: decisions, error } = await this.client
      .from('decisions')
      .select(`
        *,
        agent_runs (*),
        decision_reports (*),
        approvals (*)
      `)
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error('Workspace query failed (listDecisions).');
    }

    return (decisions || []).map((d) => this.mapDecisionFromDb(d));
  }

  async getDecision(id: string): Promise<DecisionRecord | undefined> {
    const { data, error } = await this.client
      .from('decisions')
      .select(`
        *,
        agent_runs (*),
        decision_reports (*),
        approvals (*)
      `)
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return undefined;
    return this.mapDecisionFromDb(data);
  }

  private mapDecisionFromDb(d: any): DecisionRecord {
    const reportData = Array.isArray(d.decision_reports) ? d.decision_reports[0] : d.decision_reports;
    let report: DecisionReport | undefined;

    if (reportData) {
      report = {
        decisionId: d.id,
        generatedAt: reportData.generated_at,
        executiveSummary: reportData.executive_summary,
        problemDefinition: reportData.problem_definition,
        availableEvidence: reportData.available_evidence || [],
        assumptions: reportData.assumptions || [],
        alternatives: reportData.alternatives || [],
        criteriaWeights: reportData.criteria_weights || [],
        risks: reportData.risks || [],
        recommendedOptionId: reportData.recommended_option_id,
        recommendedOptionName: reportData.recommended_option_name,
        recommendationRationale: reportData.recommendation_rationale,
        roadmapMilestones: reportData.roadmap_milestones || [],
        proposedTasks: reportData.proposed_tasks || [],
        successMetrics: reportData.success_metrics || [],
        verificationFindings: reportData.verification_findings || { verdict: 'REVISION_REQUIRED', summary: 'Verification findings are missing.', contradictions: [], unsupportedClaims: [], revisionApplied: false },
        missingInformation: reportData.missing_information || [],
        scoringMethodologyNote: reportData.scoring_methodology_note || '',
      };
    }

    const agentRuns: AgentRunRecord[] = (d.agent_runs || []).map((r: any) => ({
      id: r.id,
      decisionId: r.decision_id,
      agentRole: r.agent_role,
      cycle: r.cycle,
      status: r.status,
      startedAt: r.started_at,
      completedAt: r.completed_at,
      durationMs: r.duration_ms,
      summary: r.summary,
      structuredOutput: r.structured_output,
      error: r.error,
    }));

    const approvals: ApprovalRecord[] = (d.approvals || []).map((a: any) => ({
      id: a.id,
      decisionId: a.decision_id,
      action: a.action,
      reviewerName: a.reviewer_name,
      reviewerRole: a.reviewer_role,
      comment: a.comment,
      createdAt: a.created_at,
    }));

    return {
      id: d.id,
      title: d.title,
      category: d.category,
      problemStatement: d.problem_statement,
      objectives: d.objectives,
      budgetConstraint: d.budget_constraint,
      timelineConstraint: d.timeline_constraint,
      availableResources: d.available_resources,
      documentIds: d.document_ids || [],
      isIllustrativeSample: d.is_illustrative_sample,
      status: d.status,
      currentCycle: d.current_cycle,
      lastError: d.last_error,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      agentRuns,
      report,
      approvals: approvals.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }

  async createDecision(decision: DecisionRecord): Promise<DecisionRecord> {
    const decisionId = decision.id.includes('-') && decision.id.length === 36 ? decision.id : randomUUID();
    const { error } = await this.adminClient.from('decisions').insert({
      id: decisionId,
      user_id: this.userId,
      title: decision.title,
      category: decision.category,
      problem_statement: decision.problemStatement,
      objectives: decision.objectives,
      budget_constraint: decision.budgetConstraint,
      timeline_constraint: decision.timelineConstraint,
      available_resources: decision.availableResources,
      document_ids: decision.documentIds,
      is_illustrative_sample: Boolean(decision.isIllustrativeSample),
      status: decision.status,
      current_cycle: decision.currentCycle,
      created_at: decision.createdAt || new Date().toISOString(),
      updated_at: decision.updatedAt || new Date().toISOString(),
    });

    if (error) {
      throw new Error(`Failed to create decision in Supabase: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'decision',
      entityId: decisionId,
      action: 'DECISION_CREATED',
      actor: (await this.getProfile()).fullName,
      details: `Created decision brief "${decision.title}" (${decision.category}) in Supabase.`,
    });

    return { ...decision, id: decisionId };
  }

  async updateDecision(id: string, patch: Partial<DecisionRecord>): Promise<DecisionRecord | undefined> {
    if (patch.status === 'analyzing') {
      const { error } = await this.adminClient.rpc('begin_decision_analysis', {
        p_owner: this.userId, p_decision_id: id,
      });
      if (error) throw new Error('Decision could not enter analysis. Verify the schema and review state.');
      return this.getDecision(id);
    }
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (patch.title !== undefined) updatePayload.title = patch.title;
    if (patch.category !== undefined) updatePayload.category = patch.category;
    if (patch.problemStatement !== undefined) updatePayload.problem_statement = patch.problemStatement;
    if (patch.objectives !== undefined) updatePayload.objectives = patch.objectives;
    if (patch.budgetConstraint !== undefined) updatePayload.budget_constraint = patch.budgetConstraint;
    if (patch.timelineConstraint !== undefined) updatePayload.timeline_constraint = patch.timelineConstraint;
    if (patch.availableResources !== undefined) updatePayload.available_resources = patch.availableResources;
    if (patch.documentIds !== undefined) updatePayload.document_ids = patch.documentIds;
    if (patch.status !== undefined) updatePayload.status = patch.status;
    if (patch.currentCycle !== undefined) updatePayload.current_cycle = patch.currentCycle;
    if ('lastError' in patch) updatePayload.last_error = patch.lastError ?? null;

    const { error } = await this.adminClient.from('decisions').update(updatePayload).eq('user_id', this.userId).eq('id', id);
    if (error) {
      throw new Error(`Failed to update decision in Supabase: ${error.message}`);
    }

    return this.getDecision(id);
  }

  async deleteDecision(id: string): Promise<boolean> {
    const d = await this.getDecision(id);
    if (!d) return false;

    const { error } = await this.client.from('decisions').delete().eq('id', id);
    if (error) {
      throw new Error(`Failed to delete decision: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'decision',
      entityId: id,
      action: 'DECISION_DELETED',
      actor: (await this.getProfile()).fullName,
      details: `Deleted decision "${d.title}" from Supabase.`,
    });

    return true;
  }

  async upsertAgentRun(decisionId: string, run: AgentRunRecord): Promise<void> {
    // Verify decision ownership first
    const decision = await this.getDecision(decisionId);
    if (!decision) {
      throw new Error(`Cannot save agent run: Decision ${decisionId} not found or not owned by user.`);
    }

    const runId = run.id.includes('-') && run.id.length === 36 ? run.id : randomUUID();
    const writeClient = this.adminClient;

    const { error } = await writeClient.from('agent_runs').upsert(
      {
        id: runId,
        decision_id: decisionId,
        agent_role: run.agentRole,
        cycle: run.cycle,
        status: run.status,
        started_at: run.startedAt,
        completed_at: run.completedAt,
        duration_ms: run.durationMs,
        summary: run.summary,
        structured_output: run.structuredOutput,
        error: run.error,
      },
      { onConflict: 'decision_id,agent_role,cycle' }
    );

    if (error) {
      throw new Error('Agent run persistence failed.');
    }
  }

  async saveReport(decisionId: string, report: DecisionReport): Promise<void> {
    // Verify decision ownership first
    const decision = await this.getDecision(decisionId);
    if (!decision) {
      throw new Error(`Cannot save decision report: Decision ${decisionId} not found or not owned by user.`);
    }

    const writeClient = this.adminClient;
    const { error } = await writeClient.from('decision_reports').upsert(
      {
        decision_id: decisionId,
        generated_at: report.generatedAt || new Date().toISOString(),
        executive_summary: report.executiveSummary,
        problem_definition: report.problemDefinition,
        available_evidence: report.availableEvidence,
        assumptions: report.assumptions,
        alternatives: report.alternatives,
        criteria_weights: report.criteriaWeights,
        risks: report.risks,
        recommended_option_id: report.recommendedOptionId,
        recommended_option_name: report.recommendedOptionName,
        recommendation_rationale: report.recommendationRationale,
        roadmap_milestones: report.roadmapMilestones,
        proposed_tasks: report.proposedTasks,
        success_metrics: report.successMetrics,
        verification_findings: report.verificationFindings,
        missing_information: report.missingInformation,
        scoring_methodology_note: report.scoringMethodologyNote,
      },
      { onConflict: 'decision_id' }
    );

    if (error) {
      throw new Error(`Failed to save decision report in Supabase: ${error.message}`);
    }
  }

  async addApproval(decisionId: string, approval: ApprovalRecord): Promise<void> {
    const { error } = await this.client.from('approvals').insert({
      id: approval.id.includes('-') && approval.id.length === 36 ? approval.id : randomUUID(),
      decision_id: decisionId,
      action: approval.action,
      reviewer_name: approval.reviewerName,
      reviewer_role: approval.reviewerRole,
      comment: approval.comment,
      created_at: approval.createdAt || new Date().toISOString(),
    });

    if (error) {
      throw new Error(`Failed to insert approval: ${error.message}`);
    }
  }

  async recordApprovalDecision(params: {
    decisionId: string;
    action: ApprovalRecord['action'];
    reviewerName: string;
    reviewerRole: string;
    comment: string;
  }): Promise<{
    decision: DecisionRecord;
    approval: ApprovalRecord;
    generatedTasksCount: number;
  }> {
    // Attempt atomic stored procedure execution first
    const { data: rpcData, error: rpcError } = await this.client.rpc(
      'record_approval_and_generate_tasks',
      {
        p_decision_id: params.decisionId,
        p_action: params.action,
        p_reviewer_name: params.reviewerName,
        p_reviewer_role: params.reviewerRole,
        p_comment: params.comment,
      }
    );

    if (!rpcError && rpcData) {
      const updatedDecision = await this.getDecision(params.decisionId);
      if (!updatedDecision) throw new Error('Decision not found after approval.');
      const approval = updatedDecision.approvals.find(a => a.id === rpcData.approvalId);
      if (!approval) throw new Error('Approval could not be read after commit.');
      return {
        decision: updatedDecision,
        approval,
        generatedTasksCount: rpcData.generatedTasksCount || 0,
      };
    }

    if (rpcError?.code === 'P0002') throw Object.assign(new Error('Decision or report not found.'), { statusCode: 404 });
    if (rpcError?.code === '23514') throw Object.assign(new Error('Only decisions awaiting approval can be reviewed.'), { statusCode: 409 });
    throw new Error('Atomic approval failed. Verify the database schema.');
  }

  async listTasks(decisionId?: string): Promise<ActionTask[]> {
    let query = this.client.from('tasks').select('*').order('due_date', { ascending: true });
    if (decisionId) {
      query = query.eq('decision_id', decisionId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error('Workspace query failed (listTasks).');
    }

    return (data || []).map((t) => ({
      id: t.id,
      decisionId: t.decision_id,
      decisionTitle: t.decision_title,
      phase: t.phase,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      dueDate: t.due_date,
      progress: t.progress,
      dependencies: t.dependencies || [],
      assignee: t.assignee,
      executionBoundary: t.execution_boundary,
      notes: t.notes || '',
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    }));
  }

  async getTask(id: string): Promise<ActionTask | undefined> {
    const { data, error } = await this.client.from('tasks').select('*').eq('id', id).maybeSingle();
    if (error || !data) return undefined;

    return {
      id: data.id,
      decisionId: data.decision_id,
      decisionTitle: data.decision_title,
      phase: data.phase,
      title: data.title,
      description: data.description,
      status: data.status,
      priority: data.priority,
      dueDate: data.due_date,
      progress: data.progress,
      dependencies: data.dependencies || [],
      assignee: data.assignee,
      executionBoundary: data.execution_boundary,
      notes: data.notes || '',
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async createTasks(tasks: ActionTask[]): Promise<ActionTask[]> {
    if (tasks.length === 0) return [];

    const dbPayload = tasks.map((t) => ({
      id: t.id.includes('-') && t.id.length === 36 ? t.id : randomUUID(),
      decision_id: t.decisionId,
      decision_title: t.decisionTitle,
      phase: t.phase,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      due_date: t.dueDate,
      progress: t.progress,
      dependencies: t.dependencies,
      assignee: t.assignee,
      execution_boundary: t.executionBoundary,
      notes: t.notes,
      created_at: t.createdAt || new Date().toISOString(),
      updated_at: t.updatedAt || new Date().toISOString(),
    }));

    const { error } = await this.client.from('tasks').insert(dbPayload);
    if (error) {
      throw new Error(`Failed to create tasks in Supabase: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'task',
      entityId: tasks[0].decisionId,
      action: 'TASKS_GENERATED',
      actor: (await this.getProfile()).fullName,
      details: `Generated ${tasks.length} implementation tasks in Action Center for "${tasks[0].decisionTitle}".`,
    });

    return tasks;
  }

  async updateTask(id: string, patch: Partial<ActionTask>): Promise<ActionTask | undefined> {
    const updatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (patch.status !== undefined) updatePayload.status = patch.status;
    if (patch.priority !== undefined) updatePayload.priority = patch.priority;
    if (patch.progress !== undefined) updatePayload.progress = patch.progress;
    if (patch.dueDate !== undefined) updatePayload.due_date = patch.dueDate;
    if (patch.title !== undefined) updatePayload.title = patch.title;
    if (patch.assignee !== undefined) updatePayload.assignee = patch.assignee;
    if (patch.notes !== undefined) updatePayload.notes = patch.notes;

    const { error } = await this.client.from('tasks').update(updatePayload).eq('id', id);
    if (error) {
      throw new Error(`Failed to update task: ${error.message}`);
    }

    const updated = await this.getTask(id);
    if (updated) {
      await this.appendAuditLog({
        entityType: 'task',
        entityId: id,
        action: 'TASK_UPDATED',
        actor: (await this.getProfile()).fullName,
        details: `Updated "${updated.title}" -> status: ${updated.status}, progress: ${updated.progress}%.`,
      });
    }

    return updated;
  }

  async deleteTask(id: string): Promise<boolean> {
    const t = await this.getTask(id);
    if (!t) return false;

    const { error } = await this.client.from('tasks').delete().eq('id', id);
    if (error) {
      throw new Error(`Failed to delete task: ${error.message}`);
    }

    await this.appendAuditLog({
      entityType: 'task',
      entityId: id,
      action: 'TASK_DELETED',
      actor: (await this.getProfile()).fullName,
      details: `Removed task "${t.title}" from Action Center.`,
    });

    return true;
  }

  async listAuditLogs(limit = 100): Promise<AuditLogEntry[]> {
    const { data, error } = await this.client
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error('Workspace query failed (listAuditLogs).');
    }

    return (data || []).map((l) => ({
      id: l.id,
      entityType: l.entity_type,
      entityId: l.entity_id,
      action: l.action,
      actor: l.actor,
      details: l.details,
      createdAt: l.created_at,
    }));
  }

  async appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<AuditLogEntry> {
    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const record: AuditLogEntry = { ...entry, id, createdAt };

    if (!this.userId) return record;

    const { error } = await this.adminClient.from('audit_logs').insert({
        id,
        user_id: this.userId,
        entity_type: entry.entityType,
        entity_id: entry.entityId,
        action: entry.action,
        actor: entry.actor,
        details: entry.details,
        created_at: createdAt,
    });
    if (error) throw new Error('Audit log persistence failed.');

    return record;
  }

  async getDashboardMetrics(): Promise<DashboardMetrics> {
    const [decisions, tasks] = await Promise.all([this.listDecisions(), this.listTasks()]);

    return dashboardMetrics(decisions, tasks);
  }

  async exportAllData(): Promise<WorkspaceExport> {
    const [profile, documents, decisions, tasks, auditLogs] = await Promise.all([
      this.getProfile(),
      this.listDocuments(),
      this.listDecisions(),
      this.listTasks(),
      this.listAuditLogs(200),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      profile,
      documents,
      decisions,
      tasks,
      auditLogs,
    };
  }
}
