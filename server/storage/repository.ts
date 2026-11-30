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

export interface WorkspaceExport {
  exportedAt: string;
  version: string;
  profile: UserProfile;
  documents: KnowledgeDocument[];
  decisions: DecisionRecord[];
  tasks: ActionTask[];
  auditLogs: AuditLogEntry[];
}

/**
 * Clean data service abstraction designed for seamless swap from local JSON
 * persistence to Supabase PostgreSQL client in production.
 */
export function dashboardMetrics(decisions: DecisionRecord[], tasks: ActionTask[]): DashboardMetrics {
  const totalDecisions = decisions.length;
  const pendingApprovals = decisions.filter((d) => d.status === 'pending_approval').length;
  const completedDecisions = decisions.filter((d) => d.status === 'approved').length;
  const activeAgents = decisions.reduce(
    (sum, d) => sum + d.agentRuns.filter((r) => r.status === 'running').length,
    0
  );
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;

  const today = new Date();
  const activitySeries: { label: string; decisions: number; tasksCompleted: number }[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const day = new Date(today);
    day.setDate(today.getDate() - offset);
    const dayKey = day.toISOString().slice(0, 10);
    const label = day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const dayDecisions = decisions.filter((d) => d.createdAt.slice(0, 10) === dayKey).length;
    const dayCompletedTasks = tasks.filter(
      (t) => t.status === 'completed' && t.updatedAt.slice(0, 10) === dayKey
    ).length;
    activitySeries.push({
      label,
      decisions: dayDecisions,
      tasksCompleted: dayCompletedTasks,
    });
  }

  const latestAgentRuns = decisions
    .flatMap((d) => d.agentRuns)
    .sort((a, b) => {
      const ta = a.startedAt ? new Date(a.startedAt).getTime() : 0;
      const tb = b.startedAt ? new Date(b.startedAt).getTime() : 0;
      return tb - ta;
    })
    .slice(0, 6);

  return {
    totalDecisions,
    pendingApprovals,
    completedDecisions,
    activeAgents,
    completedTasks,
    totalTasks: tasks.length,
    activitySeries,
    recentDecisions: decisions.slice(0, 5),
    latestAgentRuns,
  };
}

export interface DataRepository {
  getProfile(): Promise<UserProfile>;
  updateProfile(patch: Partial<UserProfile>): Promise<UserProfile>;

  listDocuments(): Promise<KnowledgeDocument[]>;
  getDocument(id: string): Promise<KnowledgeDocument | undefined>;
  createDocument(doc: KnowledgeDocument): Promise<KnowledgeDocument>;
  deleteDocument(id: string): Promise<boolean>;

  listDecisions(): Promise<DecisionRecord[]>;
  getDecision(id: string): Promise<DecisionRecord | undefined>;
  createDecision(decision: DecisionRecord): Promise<DecisionRecord>;
  updateDecision(id: string, patch: Partial<DecisionRecord>): Promise<DecisionRecord | undefined>;
  deleteDecision(id: string): Promise<boolean>;

  upsertAgentRun(decisionId: string, run: AgentRunRecord): Promise<void>;
  saveReport(decisionId: string, report: DecisionReport): Promise<void>;
  addApproval(decisionId: string, approval: ApprovalRecord): Promise<void>;
  recordApprovalDecision(params: {
    decisionId: string;
    action: ApprovalRecord['action'];
    reviewerName: string;
    reviewerRole: string;
    comment: string;
  }): Promise<{
    decision: DecisionRecord;
    approval: ApprovalRecord;
    generatedTasksCount: number;
  }>;

  listTasks(decisionId?: string): Promise<ActionTask[]>;
  getTask(id: string): Promise<ActionTask | undefined>;
  createTasks(tasks: ActionTask[]): Promise<ActionTask[]>;
  updateTask(id: string, patch: Partial<ActionTask>): Promise<ActionTask | undefined>;
  deleteTask(id: string): Promise<boolean>;

  listAuditLogs(limit?: number): Promise<AuditLogEntry[]>;
  appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<AuditLogEntry>;

  getDashboardMetrics(): Promise<DashboardMetrics>;
  exportAllData(): Promise<WorkspaceExport>;
}
