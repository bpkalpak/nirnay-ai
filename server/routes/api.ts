import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import type {
  ActionTask,
  ApprovalRecord,
  DecisionCategory,
  DecisionRecord,
} from '../../src/types/nirnay.js';
import { dashboardMetrics, type DataRepository } from '../storage/repository.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { parseUploadedDocument, sanitizeTextInput } from '../utils/documentParser.js';
import { getConfiguredModel, isGeminiConfigured } from '../ai/geminiClient.js';
import {
  isDecisionRunning,
  hasPipelineCapacity,
  orchestrationEvents,
  runDecisionPipeline,
} from '../ai/orchestrator.js';
import type { RequestWithAuth } from '../middleware/auth.js';

const VALID_CATEGORIES = new Set<DecisionCategory>([
  'manufacturing',
  'msme_operations',
  'sustainability',
  'supply_chain',
  'finance',
  'technology',
  'public_policy',
]);

const VALID_CRITERION_KEYS = new Set([
  'costEfficiency',
  'operationalImpact',
  'implementationFeasibility',
  'riskResilience',
  'timeToValue',
]);

function handle(handler: (req: Request, res: Response) => Promise<void>): express.RequestHandler {
  return (req, res, next) => { handler(req, res).catch(next); };
}

const approvalLocks = new Set<string>();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB limit
    files: 1,
    fields: 0,
    parts: 2,
  },
});

export function createApiRouter(defaultRepo?: DataRepository): express.Router {
  const router = express.Router();

  let activeUploads = 0;
  const streamCounts = new Map<string, number>();
  const getRepo = (req: Request): DataRepository => {
    return (req as RequestWithAuth).repo || defaultRepo!;
  };

  const parsedRateLimit = Number(process.env.RATE_LIMIT_MAX_REQUESTS);
  const maxPerMin =
    Number.isFinite(parsedRateLimit) && parsedRateLimit > 0 ? Math.floor(parsedRateLimit) : 20;
  const generalLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    maxRequests: maxPerMin,
  });
  const aiExecutionLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 15,
    message: 'AI analysis rate limit reached. Please wait a moment before launching another run.',
  });

  router.use(generalLimiter);

  router.get('/health', (req: Request, res: Response) => {
    const isSupabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
    const user = (req as RequestWithAuth).user;
    res.json({
      ok: true,
      appName: 'Nirnay AI',
      model: getConfiguredModel(),
      geminiConfigured: isGeminiConfigured(),
      persistenceMode: isSupabase ? 'supabase_postgresql' : 'local_json',
      supabaseConfigured: isSupabase,
      authenticated: Boolean(user),
      userId: user?.id,
      rateLimitMaxPerMinute: maxPerMin,
    });
  });

  router.get('/workspace', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const isSupabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
    const user = (req as RequestWithAuth).user;
    const profile = await repo.getProfile();
    const [documents, decisions, tasks, auditLogs] = await Promise.all([
      repo.listDocuments(),
      repo.listDecisions(),
      repo.listTasks(),
      repo.listAuditLogs(100),
    ]);
    res.json({
      health: {
        ok: true,
        appName: 'Nirnay AI',
        model: getConfiguredModel(),
        geminiConfigured: isGeminiConfigured(),
        persistenceMode: isSupabase ? 'supabase_postgresql' : 'local_json',
        supabaseConfigured: isSupabase,
        authenticated: Boolean(user),
        userId: user?.id,
        rateLimitMaxPerMinute: maxPerMin,
      },
      profile,
      dashboard: dashboardMetrics(decisions, tasks),
      documents,
      decisions,
      tasks,
      auditLogs,
    });
  }));

  router.get('/dashboard', handle(async (req: Request, res: Response) => {
    const metrics = await getRepo(req).getDashboardMetrics();
    res.json(metrics);
  }));

  // Profile & Settings
  router.get('/profile', handle(async (req: Request, res: Response) => {
    const profile = await getRepo(req).getProfile();
    res.json(profile);
  }));

  router.patch('/profile', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const body = req.body as Record<string, unknown>;
    const patch: Record<string, unknown> = {};

    if (typeof body.fullName === 'string') {
      patch.fullName = sanitizeTextInput(body.fullName, 100);
    }
    if (typeof body.organizationName === 'string') {
      patch.organizationName = sanitizeTextInput(body.organizationName, 140);
    }
    if (typeof body.role === 'string') {
      patch.role = sanitizeTextInput(body.role, 80);
    }
    if (body.defaultTheme === 'dark' || body.defaultTheme === 'light') {
      patch.defaultTheme = body.defaultTheme;
    }
    if (
      typeof body.preferredCategory === 'string' &&
      VALID_CATEGORIES.has(body.preferredCategory as DecisionCategory)
    ) {
      patch.preferredCategory = body.preferredCategory;
    }
    if (typeof body.enableAutoRevision === 'boolean') {
      patch.enableAutoRevision = body.enableAutoRevision;
    }
    if (body.criteriaWeights !== undefined) {
      if (!Array.isArray(body.criteriaWeights) || body.criteriaWeights.length !== 5 ||
          new Set(body.criteriaWeights.map(w => w?.key)).size !== 5 ||
          !body.criteriaWeights.some(w => w?.weight > 0)) {
        res.status(400).json({ error: 'Provide five distinct criteria with a positive total weight.' });
        return;
      }
      const validWeights = body.criteriaWeights.every((w: Record<string, unknown>) =>
        w && VALID_CRITERION_KEYS.has(String(w.key)) && Number.isFinite(w.weight) && Number(w.weight) >= 0 && Number(w.weight) <= 100
      );
      if (!validWeights) {
        res.status(400).json({ error: 'Invalid criterion key in criteriaWeights.' });
        return;
      }
      patch.criteriaWeights = body.criteriaWeights.map((w: Record<string, unknown>) => ({
        key: String(w.key),
        label: sanitizeTextInput(String(w.label ?? ''), 60),
        weight: Math.max(0, Math.min(100, Number(w.weight ?? 0))),
        description: sanitizeTextInput(String(w.description ?? ''), 200),
      }));
    }

    const updated = await repo.updateProfile(patch);
    res.json(updated);
  }));

  // Knowledge Base Documents
  router.get('/documents', handle(async (req: Request, res: Response) => {
    const docs = await getRepo(req).listDocuments();
    res.json(docs);
  }));

  router.post(
    '/documents/upload',
    (req: Request, res: Response, next) => {
      if (activeUploads >= 2) {
        res.status(429).json({ error: 'Upload processing is busy. Retry shortly.' });
        return;
      }
      activeUploads++;
      let released = false;
      const release = () => {
        if (!released) activeUploads--;
        released = true;
      };
      res.once('finish', release);
      res.once('close', release);
      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const msg = err instanceof Error ? err.message : 'File upload failed.';
          res.status(400).json({ error: msg });
          return;
        }
        next();
      });
    },
    handle(async (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({ error: 'No file attached. Please select a PDF, CSV, or TXT file.' });
        return;
      }
      try {
        const parsed = await parseUploadedDocument(req.file);
        const created = await getRepo(req).createDocument(parsed);
        res.status(201).json(created);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to process document.';
        res.status(400).json({ error: message });
      }
    })
  );

  router.delete('/documents/:id', handle(async (req: Request, res: Response) => {
    const deleted = await getRepo(req).deleteDocument(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ deleted: true });
  }));

  // Decisions
  router.get('/decisions', handle(async (req: Request, res: Response) => {
    const list = await getRepo(req).listDecisions();
    res.json(list);
  }));

  router.get('/decisions/:id', handle(async (req: Request, res: Response) => {
    const decision = await getRepo(req).getDecision(String(req.params.id));
    if (!decision) {
      res.status(404).json({ error: 'Decision not found.' });
      return;
    }
    res.json(decision);
  }));

  router.post('/decisions', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const body = req.body as Record<string, unknown>;
    const title = sanitizeTextInput(String(body.title ?? ''), 160);
    const problemStatement = sanitizeTextInput(String(body.problemStatement ?? ''), 6000);
    const objectives = sanitizeTextInput(String(body.objectives ?? ''), 3000);
    const budgetConstraint = sanitizeTextInput(String(body.budgetConstraint ?? ''), 300);
    const timelineConstraint = sanitizeTextInput(String(body.timelineConstraint ?? ''), 300);
    const availableResources = sanitizeTextInput(String(body.availableResources ?? ''), 2000);
    const rawCategory = String(body.category ?? 'msme_operations');
    const category: DecisionCategory = VALID_CATEGORIES.has(rawCategory as DecisionCategory)
      ? (rawCategory as DecisionCategory)
      : 'msme_operations';

    if (!title || !problemStatement || !objectives) {
      res.status(400).json({
        error: 'Title, problem statement, and objectives are required.',
      });
      return;
    }

    const documentIds = Array.isArray(body.documentIds)
      ? body.documentIds.map((id) => String(id)).slice(0, 10)
      : [];

    const now = new Date().toISOString();
    const record: DecisionRecord = {
      id: randomUUID(),
      title,
      category,
      problemStatement,
      objectives,
      budgetConstraint: budgetConstraint || 'Not specified',
      timelineConstraint: timelineConstraint || 'Not specified',
      availableResources: availableResources || 'Standard internal team',
      documentIds,
      isIllustrativeSample: Boolean(body.isIllustrativeSample),
      status: 'draft',
      currentCycle: 1,
      createdAt: now,
      updatedAt: now,
      agentRuns: [],
      approvals: [],
    };

    const created = await repo.createDecision(record);
    res.status(201).json(created);
  }));

  router.delete('/decisions/:id', handle(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const repo = getRepo(req);
    if (isDecisionRunning(id)) {
      res.status(409).json({ error: 'Cannot delete a decision while agents are actively running.' });
      return;
    }
    const deleted = await repo.deleteDecision(id);
    if (!deleted) {
      res.status(404).json({ error: 'Decision not found.' });
      return;
    }
    res.json({ deleted: true });
  }));

  // Launch or Retry Multi-Agent Analysis
  const startAnalysisHandler = handle(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const repo = getRepo(req);
    const decision = await repo.getDecision(id);
    if (!decision) {
      res.status(404).json({ error: 'Decision not found.' });
      return;
    }
    if (decision.status === 'approved' || decision.status === 'rejected' || decision.status === 'pending_approval') {
      res.status(409).json({
        error: `Decision is already ${decision.status} and cannot be re-executed.`,
      });
      return;
    }
    if (!isGeminiConfigured()) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets to execute multi-agent analysis.',
      });
      return;
    }
    if (isDecisionRunning(id)) {
      res.status(202).json({ status: 'already_running', decisionId: id });
      return;
    }

    // Launch orchestration asynchronously and stream progress via SSE / polling
    if (!hasPipelineCapacity()) {
      res.status(429).json({ error: 'Analysis capacity reached. Retry shortly.' });
      return;
    }
    void runDecisionPipeline(repo, id).catch(() => {
      console.error('Analysis state could not be persisted.');
    });
    res.status(202).json({ status: 'started', decisionId: id });
  });

  router.post('/decisions/:id/run', aiExecutionLimiter, startAnalysisHandler);
  router.post('/decisions/:id/retry', aiExecutionLimiter, startAnalysisHandler);

  // Server-Sent Events for live Agent Workspace streaming
  router.get('/decisions/:id/events', handle(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const repo = getRepo(req);
    const decision = await repo.getDecision(id);
    if (!decision) {
      res.status(404).json({ error: 'Decision not found.' });
      return;
    }

    const owner = (req as RequestWithAuth).user?.id || req.ip || 'local';
    if ((streamCounts.get(owner) || 0) >= 4) {
      res.status(429).json({ error: 'Too many open workspace streams.' });
      return;
    }
    streamCounts.set(owner, (streamCounts.get(owner) || 0) + 1);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: unknown) => {
      if (res.writableLength > 256 * 1024) { res.end(); return; }
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent({ type: 'snapshot', decision, interrupted: decision.status === 'analyzing' && !isDecisionRunning(id) });

    const listener = (payload: unknown) => {
      sendEvent(payload);
    };

    const channel = `decision:${id}`;
    orchestrationEvents.on(channel, listener);

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    const expiry = setTimeout(() => res.end(), 5 * 60000);
    res.on('close', () => {
      clearTimeout(expiry);
      const remaining = (streamCounts.get(owner) || 1) - 1;
      if (remaining) streamCounts.set(owner, remaining);
      else streamCounts.delete(owner);
      clearInterval(heartbeat);
      orchestrationEvents.off(channel, listener);
      res.end();
    });
  }));

  // Human-in-the-loop Approval Engine
  router.post('/decisions/:id/approve', handle(async (req: Request, res: Response) => {
    const id = String(req.params.id);
    const repo = getRepo(req);
    const authUser = (req as RequestWithAuth).user;
    const body = req.body as Record<string, unknown>;
    const action = String(body.action ?? '');
    if (
      action !== 'approved' &&
      action !== 'rejected' &&
      action !== 'revision_requested'
    ) {
      res.status(400).json({
        error: 'Action must be "approved", "rejected", or "revision_requested".',
      });
      return;
    }

    const comment = sanitizeTextInput(String(body.comment ?? ''), 1500);
    if (!comment) {
      res.status(400).json({ error: 'A reviewer comment is required for auditability.' });
      return;
    }

    if (approvalLocks.has(id)) {
      res.status(409).json({
        error: 'Another approval request for this decision is currently being processed.',
      });
      return;
    }

    approvalLocks.add(id);
    try {
      const profile = await repo.getProfile();
      // If user is authenticated, enforce identity rather than trusting spoofed request bodies
      const reviewerName = sanitizeTextInput(
        authUser ? (authUser.fullName || authUser.id) : String(body.reviewerName ?? profile.fullName),
        100
      );
      const reviewerRole = sanitizeTextInput(
        authUser ? (authUser.role || 'Decision owner') : String(body.reviewerRole ?? profile.role),
        80
      );

      const result = await repo.recordApprovalDecision({
        decisionId: id,
        action,
        reviewerName,
        reviewerRole,
        comment,
      });

      res.json(result);
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const message = statusCode < 500 && err instanceof Error ? err.message : 'Approval transaction could not be confirmed.';
      res.status(statusCode).json({ error: message });
    } finally {
      approvalLocks.delete(id);
    }
  }));

  // Action Center Tasks
  router.get('/tasks', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const decisionId = req.query.decisionId ? String(req.query.decisionId) : undefined;
    const tasks = await repo.listTasks(decisionId);
    res.json(tasks);
  }));

  router.post('/tasks', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const body = req.body as Record<string, unknown>;
    const title = sanitizeTextInput(String(body.title ?? ''), 160);
    const decisionId = String(body.decisionId ?? '');
    if (!title || !decisionId) {
      res.status(400).json({ error: 'Task title and decisionId are required.' });
      return;
    }
    const decision = await repo.getDecision(decisionId);
    if (!decision || decision.status !== 'approved') {
      res.status(400).json({
        error: 'Tasks can only be added to explicitly approved decisions.',
      });
      return;
    }

    const now = new Date().toISOString();
    const task: ActionTask = {
      id: randomUUID(),
      decisionId,
      decisionTitle: decision.title,
      phase: sanitizeTextInput(String(body.phase ?? 'Execution'), 80),
      title,
      description: sanitizeTextInput(String(body.description ?? ''), 1000),
      status: 'todo',
      priority:
        body.priority === 'low' ||
        body.priority === 'medium' ||
        body.priority === 'high' ||
        body.priority === 'critical'
          ? body.priority
          : 'medium',
      dueDate:
        typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)
          ? body.dueDate
          : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      progress: 0,
      dependencies: Array.isArray(body.dependencies)
        ? body.dependencies.map((d) => sanitizeTextInput(String(d), 100))
        : [],
      assignee: sanitizeTextInput(String(body.assignee ?? 'Operations Lead'), 80),
      executionBoundary: 'internal_tracking',
      notes: sanitizeTextInput(String(body.notes ?? ''), 1000),
      createdAt: now,
      updatedAt: now,
    };

    await repo.createTasks([task]);
    res.status(201).json(task);
  }));

  router.patch('/tasks/:id', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const id = String(req.params.id);
    const body = req.body as Record<string, unknown>;
    const patch: Partial<ActionTask> = {};

    if (body.status === 'todo' || body.status === 'in_progress' || body.status === 'completed') {
      patch.status = body.status;
      if (body.status === 'completed' && body.progress === undefined) {
        patch.progress = 100;
      } else if (body.status === 'todo' && body.progress === undefined) {
        patch.progress = 0;
      }
    }
    if (
      body.priority === 'low' ||
      body.priority === 'medium' ||
      body.priority === 'high' ||
      body.priority === 'critical'
    ) {
      patch.priority = body.priority;
    }
    if (typeof body.progress === 'number') {
      patch.progress = Math.max(0, Math.min(100, Math.round(body.progress)));
    }
    if (typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate)) {
      patch.dueDate = body.dueDate;
    }
    if (typeof body.title === 'string') {
      patch.title = sanitizeTextInput(body.title, 160);
    }
    if (typeof body.assignee === 'string') {
      patch.assignee = sanitizeTextInput(body.assignee, 80);
    }
    if (typeof body.notes === 'string') {
      patch.notes = sanitizeTextInput(body.notes, 1000);
    }

    const updated = await repo.updateTask(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json(updated);
  }));

  router.delete('/tasks/:id', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const deleted = await repo.deleteTask(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ deleted: true });
  }));

  // Audit logs & export
  router.get('/audit-logs', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const logs = await repo.listAuditLogs(limit);
    res.json(logs);
  }));

  router.get('/export', handle(async (req: Request, res: Response) => {
    const repo = getRepo(req);
    const data = await repo.exportAllData();
    res.setHeader('Content-Disposition', 'attachment; filename="nirnay-ai-workspace-export.json"');
    res.json(data);
  }));

  return router;
}
