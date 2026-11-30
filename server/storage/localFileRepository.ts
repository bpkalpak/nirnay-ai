import fs from 'fs';
import path from 'path';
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

interface PersistedState {
  profile: UserProfile;
  documents: KnowledgeDocument[];
  decisions: DecisionRecord[];
  tasks: ActionTask[];
  auditLogs: AuditLogEntry[];
}

export class LocalFileRepository implements DataRepository {
  private readonly dataFilePath: string;
  private state: PersistedState;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(dataDir?: string) {
    const resolvedDir = dataDir ?? (process.env.VERCEL ? '/tmp/.nirnay-data' : path.resolve(process.cwd(), '.data'));
    if (!fs.existsSync(resolvedDir)) {
      fs.mkdirSync(resolvedDir, { recursive: true });
    }
    this.dataFilePath = path.join(resolvedDir, 'nirnay-db.json');
    this.state = this.loadOrInitialize();
  }

  private loadOrInitialize(): PersistedState {
    if (fs.existsSync(this.dataFilePath)) {
      try {
        const raw = fs.readFileSync(this.dataFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        return {
          profile: parsed.profile ?? { ...DEFAULT_PROFILE },
          documents: Array.isArray(parsed.documents) ? parsed.documents : [...ILLUSTRATIVE_DOCUMENTS],
          decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        };
      } catch {
        // Re-initialize cleanly if corrupted
      }
    }

    const initial: PersistedState = {
      profile: { ...DEFAULT_PROFILE },
      documents: [...ILLUSTRATIVE_DOCUMENTS],
      decisions: [],
      tasks: [],
      auditLogs: [
        {
          id: randomUUID(),
          entityType: 'system',
          entityId: 'nirnay-workspace',
          action: 'WORKSPACE_INITIALIZED',
          actor: 'System',
          details: 'Initialized local persistence with illustrative MSME reference documents.',
          createdAt: new Date().toISOString(),
        },
      ],
    };
    this.persistSync(initial);
    return initial;
  }

  private persistSync(snapshot: PersistedState): void {
    const tempPath = `${this.dataFilePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tempPath, this.dataFilePath);
  }

  private async persist(): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(this.state)) as PersistedState;
    this.writeQueue = this.writeQueue.then(async () => {
      this.persistSync(snapshot);
    });
    await this.writeQueue;
  }

  async getProfile(): Promise<UserProfile> {
    return this.state.profile;
  }

  async updateProfile(patch: Partial<UserProfile>): Promise<UserProfile> {
    this.state.profile = {
      ...this.state.profile,
      ...patch,
      id: this.state.profile.id,
    };
    await this.appendAuditLog({
      entityType: 'profile',
      entityId: this.state.profile.id,
      action: 'PROFILE_UPDATED',
      actor: this.state.profile.fullName,
      details: 'Updated workspace profile and orchestration preferences.',
    });
    await this.persist();
    return this.state.profile;
  }

  async listDocuments(): Promise<KnowledgeDocument[]> {
    return [...this.state.documents].sort(
      (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
    );
  }

  async getDocument(id: string): Promise<KnowledgeDocument | undefined> {
    return this.state.documents.find((d) => d.id === id);
  }

  async createDocument(doc: KnowledgeDocument): Promise<KnowledgeDocument> {
    this.state.documents.unshift(doc);
    await this.appendAuditLog({
      entityType: 'document',
      entityId: doc.id,
      action: 'DOCUMENT_UPLOADED',
      actor: this.state.profile.fullName,
      details: `Added ${doc.fileType.toUpperCase()} document "${doc.name}" (${doc.sizeBytes} bytes).`,
    });
    await this.persist();
    return doc;
  }

  async deleteDocument(id: string): Promise<boolean> {
    const idx = this.state.documents.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.documents.splice(idx, 1);
    for (const decision of this.state.decisions) {
      decision.documentIds = decision.documentIds.filter((docId) => docId !== id);
    }
    await this.appendAuditLog({
      entityType: 'document',
      entityId: id,
      action: 'DOCUMENT_DELETED',
      actor: this.state.profile.fullName,
      details: `Removed document "${removed.name}" from Knowledge Base.`,
    });
    await this.persist();
    return true;
  }

  async listDecisions(): Promise<DecisionRecord[]> {
    return [...this.state.decisions].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  async getDecision(id: string): Promise<DecisionRecord | undefined> {
    return this.state.decisions.find((d) => d.id === id);
  }

  async createDecision(decision: DecisionRecord): Promise<DecisionRecord> {
    this.state.decisions.unshift(decision);
    await this.appendAuditLog({
      entityType: 'decision',
      entityId: decision.id,
      action: 'DECISION_CREATED',
      actor: this.state.profile.fullName,
      details: `Created decision brief "${decision.title}" (${decision.category}).`,
    });
    await this.persist();
    return decision;
  }

  async updateDecision(id: string, patch: Partial<DecisionRecord>): Promise<DecisionRecord | undefined> {
    const decision = this.state.decisions.find((d) => d.id === id);
    if (!decision) return undefined;
    Object.assign(decision, patch, { updatedAt: new Date().toISOString() });
    await this.persist();
    return decision;
  }

  async deleteDecision(id: string): Promise<boolean> {
    const idx = this.state.decisions.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.decisions.splice(idx, 1);
    this.state.tasks = this.state.tasks.filter((t) => t.decisionId !== id);
    await this.appendAuditLog({
      entityType: 'decision',
      entityId: id,
      action: 'DECISION_DELETED',
      actor: this.state.profile.fullName,
      details: `Deleted decision "${removed.title}".`,
    });
    await this.persist();
    return true;
  }

  async upsertAgentRun(decisionId: string, run: AgentRunRecord): Promise<void> {
    const decision = this.state.decisions.find((d) => d.id === decisionId);
    if (!decision) return;
    const existingIdx = decision.agentRuns.findIndex(
      (r) => r.agentRole === run.agentRole && r.cycle === run.cycle
    );
    if (existingIdx >= 0) {
      decision.agentRuns[existingIdx] = run;
    } else {
      decision.agentRuns.push(run);
    }
    decision.updatedAt = new Date().toISOString();
    await this.persist();
  }

  async saveReport(decisionId: string, report: DecisionReport): Promise<void> {
    const decision = this.state.decisions.find((d) => d.id === decisionId);
    if (!decision) return;
    decision.report = report;
    decision.updatedAt = new Date().toISOString();
    await this.persist();
  }

  async addApproval(decisionId: string, approval: ApprovalRecord): Promise<void> {
    const decision = this.state.decisions.find((d) => d.id === decisionId);
    if (!decision) return;
    decision.approvals.unshift(approval);
    decision.updatedAt = new Date().toISOString();
    await this.appendAuditLog({
      entityType: 'approval',
      entityId: approval.id,
      action: `DECISION_${approval.action.toUpperCase()}`,
      actor: approval.reviewerName,
      details: `${approval.action} "${decision.title}": ${approval.comment}`,
    });
    await this.persist();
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
    const decision = this.state.decisions.find((d) => d.id === params.decisionId);
    if (!decision) {
      throw Object.assign(new Error('Decision not found.'), { statusCode: 404 });
    }
    if (!decision.report) {
      throw Object.assign(new Error('Cannot review a decision without a completed report.'), {
        statusCode: 400,
      });
    }
    if (decision.status !== 'pending_approval') {
      throw Object.assign(
        new Error(
          `Invalid decision status transition from "${decision.status}" to "${params.action}". Only "pending_approval" decisions can be reviewed.`
        ),
        { statusCode: 409 }
      );
    }

    const now = new Date();
    const approval: ApprovalRecord = {
      id: randomUUID(),
      decisionId: params.decisionId,
      action: params.action,
      reviewerName: params.reviewerName,
      reviewerRole: params.reviewerRole,
      comment: params.comment,
      createdAt: now.toISOString(),
    };

    decision.approvals.unshift(approval);
    decision.status = params.action;
    decision.updatedAt = now.toISOString();

    await this.appendAuditLog({
      entityType: 'approval',
      entityId: approval.id,
      action: `DECISION_${approval.action.toUpperCase()}`,
      actor: approval.reviewerName,
      details: `${approval.action} "${decision.title}": ${approval.comment}`,
    });

    let createdTasks: ActionTask[] = [];
    if (params.action === 'approved') {
      const existingTasks = this.state.tasks.filter((t) => t.decisionId === params.decisionId);
      if (existingTasks.length === 0) {
        let cumulativeDays = 0;
        createdTasks = decision.report.proposedTasks.map((draft) => {
          cumulativeDays += Math.max(1, draft.durationDays);
          const due = new Date(now);
          due.setDate(now.getDate() + cumulativeDays);
          return {
            id: randomUUID(),
            decisionId: params.decisionId,
            decisionTitle: decision.title,
            phase: draft.phase,
            title: draft.title,
            description: draft.description,
            status: 'todo',
            priority: draft.priority,
            dueDate: due.toISOString().slice(0, 10),
            progress: 0,
            dependencies: draft.dependencies,
            assignee: draft.ownerRole,
            executionBoundary: 'internal_tracking',
            notes: draft.deliverable ? `Expected deliverable: ${draft.deliverable}` : '',
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          };
        });
        this.state.tasks.push(...createdTasks);
        await this.appendAuditLog({
          entityType: 'task',
          entityId: params.decisionId,
          action: 'TASKS_GENERATED',
          actor: approval.reviewerName,
          details: `Generated ${createdTasks.length} implementation tasks in Action Center for "${decision.title}".`,
        });
      }
    }

    await this.persist();
    return {
      decision: JSON.parse(JSON.stringify(decision)) as DecisionRecord,
      approval,
      generatedTasksCount: createdTasks.length,
    };
  }

  async listTasks(decisionId?: string): Promise<ActionTask[]> {
    const items = decisionId
      ? this.state.tasks.filter((t) => t.decisionId === decisionId)
      : this.state.tasks;
    return [...items].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  async getTask(id: string): Promise<ActionTask | undefined> {
    return this.state.tasks.find((t) => t.id === id);
  }

  async createTasks(tasks: ActionTask[]): Promise<ActionTask[]> {
    this.state.tasks.push(...tasks);
    if (tasks.length > 0) {
      await this.appendAuditLog({
        entityType: 'task',
        entityId: tasks[0].decisionId,
        action: 'TASKS_GENERATED',
        actor: this.state.profile.fullName,
        details: `Generated ${tasks.length} implementation tasks in Action Center for "${tasks[0].decisionTitle}".`,
      });
    }
    await this.persist();
    return tasks;
  }

  async updateTask(id: string, patch: Partial<ActionTask>): Promise<ActionTask | undefined> {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return undefined;
    Object.assign(task, patch, { updatedAt: new Date().toISOString() });
    await this.appendAuditLog({
      entityType: 'task',
      entityId: id,
      action: 'TASK_UPDATED',
      actor: this.state.profile.fullName,
      details: `Updated "${task.title}" -> status: ${task.status}, progress: ${task.progress}%.`,
    });
    await this.persist();
    return task;
  }

  async deleteTask(id: string): Promise<boolean> {
    const idx = this.state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    const [removed] = this.state.tasks.splice(idx, 1);
    await this.appendAuditLog({
      entityType: 'task',
      entityId: id,
      action: 'TASK_DELETED',
      actor: this.state.profile.fullName,
      details: `Removed task "${removed.title}".`,
    });
    await this.persist();
    return true;
  }

  async listAuditLogs(limit = 100): Promise<AuditLogEntry[]> {
    return [...this.state.auditLogs]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit);
  }

  async appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): Promise<AuditLogEntry> {
    const record: AuditLogEntry = {
      ...entry,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.state.auditLogs.unshift(record);
    if (this.state.auditLogs.length > 500) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 500);
    }
    return record;
  }

  async getDashboardMetrics(): Promise<DashboardMetrics> {
    const decisions = await this.listDecisions();
    const tasks = await this.listTasks();

    return dashboardMetrics(decisions, tasks);
  }

  async exportAllData(): Promise<WorkspaceExport> {
    return {
      exportedAt: new Date().toISOString(),
      version: '1.0.0',
      profile: this.state.profile,
      documents: this.state.documents,
      decisions: this.state.decisions,
      tasks: this.state.tasks,
      auditLogs: this.state.auditLogs,
    };
  }
}
