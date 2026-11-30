import type {
  ActionTask,
  ApprovalRecord,
  AuditLogEntry,
  DashboardMetrics,
  DecisionCategory,
  DecisionRecord,
  KnowledgeDocument,
  SystemHealth,
  UserProfile,
} from '../types/nirnay';

let currentAuthToken: string | null = null;

export function setApiAuthToken(token: string | null) {
  currentAuthToken = token;
}

export function getApiAuthToken(): string | null {
  return currentAuthToken;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options?.headers as Record<string, string> ?? {}),
  };

  if (currentAuthToken) {
    headers['Authorization'] = `Bearer ${currentAuthToken}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody.error) message = errBody.error;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  exportWorkspace: () => request<unknown>('/api/export'),
  getHealth: () => request<SystemHealth>('/api/health'),
  getWorkspace: () =>
    request<{
      health: SystemHealth;
      profile: UserProfile;
      dashboard: DashboardMetrics;
      documents: KnowledgeDocument[];
      decisions: DecisionRecord[];
      tasks: ActionTask[];
      auditLogs: AuditLogEntry[];
    }>('/api/workspace'),
  getDashboard: () => request<DashboardMetrics>('/api/dashboard'),

  getProfile: () => request<UserProfile>('/api/profile'),
  updateProfile: (patch: Partial<UserProfile>) =>
    request<UserProfile>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  listDocuments: () => request<KnowledgeDocument[]>('/api/documents'),
  uploadDocument: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<KnowledgeDocument>('/api/documents/upload', {
      method: 'POST',
      body: form,
    });
  },
  deleteDocument: (id: string) =>
    request<{ deleted: boolean }>(`/api/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listDecisions: () => request<DecisionRecord[]>('/api/decisions'),
  getDecision: (id: string) =>
    request<DecisionRecord>(`/api/decisions/${encodeURIComponent(id)}`),
  createDecision: (payload: {
    title: string;
    category: DecisionCategory;
    problemStatement: string;
    objectives: string;
    budgetConstraint: string;
    timelineConstraint: string;
    availableResources: string;
    documentIds: string[];
    isIllustrativeSample?: boolean;
  }) =>
    request<DecisionRecord>('/api/decisions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteDecision: (id: string) =>
    request<{ deleted: boolean }>(`/api/decisions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  runDecision: (id: string) =>
    request<{ status: string; decisionId: string }>(
      `/api/decisions/${encodeURIComponent(id)}/run`,
      { method: 'POST' }
    ),
  retryDecision: (id: string) =>
    request<{ status: string; decisionId: string }>(
      `/api/decisions/${encodeURIComponent(id)}/retry`,
      { method: 'POST' }
    ),
  approveDecision: (
    id: string,
    payload: {
      action: 'approved' | 'rejected' | 'revision_requested';
      comment: string;
      reviewerName?: string;
      reviewerRole?: string;
    }
  ) =>
    request<{
      decision: DecisionRecord;
      approval: ApprovalRecord;
      generatedTasksCount: number;
    }>(`/api/decisions/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listTasks: (decisionId?: string) =>
    request<ActionTask[]>(
      decisionId ? `/api/tasks?decisionId=${encodeURIComponent(decisionId)}` : '/api/tasks'
    ),
  createTask: (payload: {
    decisionId: string;
    title: string;
    phase: string;
    description: string;
    priority: ActionTask['priority'];
    dueDate: string;
    assignee: string;
    notes?: string;
  }) =>
    request<ActionTask>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTask: (id: string, patch: Partial<ActionTask>) =>
    request<ActionTask>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteTask: (id: string) =>
    request<{ deleted: boolean }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listAuditLogs: (limit = 100) => request<AuditLogEntry[]>(`/api/audit-logs?limit=${limit}`),
};

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportTasksToCsv(tasks: ActionTask[]): string {
  const escapeCell = (val: string | number) => {
    const str = String(val).replace(/"/g, '""');
    return `"${/^[\s]*[=+@-]|^[\t\r\n]/.test(str) ? "'" : ""}${str}"`;
  };
  const headers = [
    'Task ID',
    'Decision',
    'Phase',
    'Title',
    'Status',
    'Priority',
    'Due Date',
    'Progress (%)',
    'Assignee',
    'Dependencies',
    'Execution Boundary',
    'Notes',
  ];
  const rows = tasks.map((t) =>
    [
      t.id,
      t.decisionTitle,
      t.phase,
      t.title,
      t.status,
      t.priority,
      t.dueDate,
      t.progress,
      t.assignee,
      t.dependencies.join('; '),
      t.executionBoundary,
      t.notes,
    ]
      .map(escapeCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export function exportTasksToIcs(tasks: ActionTask[]): string {
  const formatIcsDate = (dateStr: string) => dateStr.replace(/-/g, '');
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const escapeIcs = (str: string) =>
    str.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const events = tasks.map((t) => {
    const start = formatIcsDate(t.dueDate);
    return [
      'BEGIN:VEVENT',
      `UID:${t.id}@nirnay.ai`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `SUMMARY:${escapeIcs(`[Nirnay AI] ${t.title}`)}`,
      `DESCRIPTION:${escapeIcs(`Decision: ${t.decisionTitle}\nPhase: ${t.phase}\nPriority: ${t.priority}\nOwner: ${t.assignee}\n\n${t.description}`)}`,
      'END:VEVENT',
    ].join('\r\n');
  });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nirnay AI//Action Center//EN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}
