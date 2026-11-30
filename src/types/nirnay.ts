export type DecisionCategory =
  | 'manufacturing'
  | 'msme_operations'
  | 'sustainability'
  | 'supply_chain'
  | 'finance'
  | 'technology'
  | 'public_policy';

export type DecisionStatus =
  | 'draft'
  | 'analyzing'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'revision_requested'
  | 'failed';

export type AgentRole =
  | 'orchestrator'
  | 'research'
  | 'reasoning'
  | 'risk'
  | 'planning'
  | 'verification';

export type AgentRunStatus = 'pending' | 'running' | 'completed' | 'failed';

export type CriterionKey =
  | 'costEfficiency'
  | 'operationalImpact'
  | 'implementationFeasibility'
  | 'riskResilience'
  | 'timeToValue';

export interface CriteriaWeight {
  key: CriterionKey;
  label: string;
  weight: number; // percentage summing to 100
  description: string;
}

export interface KnowledgeDocument {
  id: string;
  name: string;
  fileType: 'pdf' | 'csv' | 'txt';
  sizeBytes: number;
  uploadedAt: string;
  summary: string;
  extractedText: string;
  previewLines: string[];
  rowCount?: number;
  pageCount?: number;
  isIllustrativeSample?: boolean;
  tags: string[];
}

export interface AgentRunRecord {
  id: string;
  decisionId: string;
  agentRole: AgentRole;
  cycle: number;
  status: AgentRunStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  summary: string;
  structuredOutput?: Record<string, unknown>;
  error?: string;
}

export interface EvidenceItem {
  claim: string;
  source: string;
  citation: string;
  type: 'document' | 'user_input' | 'derived';
}

export interface AlternativeOption {
  id: string;
  name: string;
  description: string;
  estimatedCost: string;
  estimatedTimeline: string;
  pros: string[];
  cons: string[];
  scores: Record<CriterionKey, number>; // 1..10
  justifications: Record<CriterionKey, string>;
  weightedTotal: number; // Deterministic weighted score out of 100
  rank: number;
}

export interface RiskItem {
  id: string;
  category: 'financial' | 'operational' | 'technical' | 'implementation';
  affectedOption?: string;
  title: string;
  description: string;
  likelihood: number; // 1..5
  impact: number; // 1..5
  severityScore: number; // likelihood * impact (1..25)
  severityLevel: 'low' | 'medium' | 'high' | 'critical';
  mitigation: string;
}

export interface PlanTaskDraft {
  id: string;
  phase: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  durationDays: number;
  dependencies: string[];
  ownerRole: string;
  deliverable: string;
}

export interface RoadmapMilestone {
  phase: string;
  objective: string;
  duration: string;
  deliverables: string[];
}

export interface SuccessMetric {
  metric: string;
  target: string;
  measurementMethod: string;
  timeframe: string;
}

export interface VerificationFindings {
  verdict: 'PASS' | 'REVISION_REQUIRED';
  summary: string;
  contradictions: string[];
  unsupportedClaims: string[];
  revisionApplied: boolean;
  revisionNotes?: string;
}

export interface DecisionReport {
  decisionId: string;
  generatedAt: string;
  executiveSummary: string;
  problemDefinition: string;
  availableEvidence: EvidenceItem[];
  assumptions: string[];
  alternatives: AlternativeOption[];
  criteriaWeights: CriteriaWeight[];
  risks: RiskItem[];
  recommendedOptionId: string;
  recommendedOptionName: string;
  recommendationRationale: string;
  roadmapMilestones: RoadmapMilestone[];
  proposedTasks: PlanTaskDraft[];
  successMetrics: SuccessMetric[];
  verificationFindings: VerificationFindings;
  missingInformation: string[];
  scoringMethodologyNote: string;
}

export interface ApprovalRecord {
  id: string;
  decisionId: string;
  action: 'approved' | 'rejected' | 'revision_requested';
  reviewerName: string;
  reviewerRole: string;
  comment: string;
  createdAt: string;
}

export interface ActionTask {
  id: string;
  decisionId: string;
  decisionTitle: string;
  phase: string;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'completed';
  priority: 'low' | 'medium' | 'high' | 'critical';
  dueDate: string;
  progress: number;
  dependencies: string[];
  assignee: string;
  executionBoundary: 'internal_tracking' | 'external_manual_action';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  entityType: 'decision' | 'document' | 'approval' | 'task' | 'profile' | 'system';
  entityId: string;
  action: string;
  actor: string;
  details: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  organizationName: string;
  role: string;
  defaultTheme: 'dark' | 'light';
  preferredCategory: DecisionCategory;
  enableAutoRevision: boolean;
  criteriaWeights: CriteriaWeight[];
}

export interface DecisionRecord {
  id: string;
  title: string;
  category: DecisionCategory;
  problemStatement: string;
  objectives: string;
  budgetConstraint: string;
  timelineConstraint: string;
  availableResources: string;
  documentIds: string[];
  isIllustrativeSample?: boolean;
  status: DecisionStatus;
  currentCycle: number;
  createdAt: string;
  updatedAt: string;
  agentRuns: AgentRunRecord[];
  report?: DecisionReport;
  approvals: ApprovalRecord[];
  lastError?: string;
}

export interface DashboardMetrics {
  totalDecisions: number;
  pendingApprovals: number;
  completedDecisions: number;
  activeAgents: number;
  completedTasks: number;
  totalTasks: number;
  activitySeries: {
    label: string;
    decisions: number;
    tasksCompleted: number;
  }[];
  recentDecisions: DecisionRecord[];
  latestAgentRuns: AgentRunRecord[];
}

export interface SystemHealth {
  ok: boolean;
  appName: string;
  model: string;
  geminiConfigured: boolean;
  persistenceMode: 'local_json' | 'supabase';
  supabaseConfigured: boolean;
  rateLimitMaxPerMinute: number;
}
