import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { reportToMarkdown } from '../src/pages/DecisionReportsPage.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { LocalFileRepository } from '../server/storage/localFileRepository.js';
import { createApiRouter } from '../server/routes/api.js';
import {
  computeDeterministicMatrix,
  computeSeverityLevel,
  normalizeWeights,
} from '../server/ai/scoring.js';
import { parseAndValidateStructuredJson } from '../server/ai/geminiClient.js';
import { parseUploadedDocument, sanitizeFilename } from '../server/utils/documentParser.js';
import { createRateLimiter } from '../server/middleware/rateLimit.js';
import type { CriteriaWeight, DecisionRecord, DecisionReport, RiskItem } from '../src/types/nirnay.js';

function createSampleReport(decisionId: string): DecisionReport {
  return {
    decisionId,
    generatedAt: new Date().toISOString(),
    executiveSummary: 'Phased VFD retrofit ranked #1 with deterministic score 82.5/100.',
    problemDefinition: 'Reduce peak power draw within Rs 10 Lakh budget and 90 days.',
    availableEvidence: [
      {
        claim: 'Peak demand penalty recorded in monthly tariff log.',
        source: 'sample_tariff.csv',
        citation: 'Row 1',
        type: 'document',
      },
    ],
    assumptions: ['Baseline kVA demand remains steady over 90 days.'],
    alternatives: [
      {
        id: 'opt-1',
        name: 'Phased VFD Retrofit',
        description: 'Install VFDs on top 2 motors first.',
        estimatedCost: 'INR 8.2 Lakh',
        estimatedTimeline: '60 days',
        pros: ['Within budget', 'Fast ROI'],
        cons: ['Requires weekend shutdown'],
        scores: {
          costEfficiency: 9,
          operationalImpact: 8,
          implementationFeasibility: 8,
          riskResilience: 8,
          timeToValue: 8,
        },
        justifications: {
          costEfficiency: 'Saves ~18% on peak tariff.',
          operationalImpact: 'Direct kVA drop.',
          implementationFeasibility: 'Uses local OEM.',
          riskResilience: 'Staged rollout.',
          timeToValue: '60-day completion.',
        },
        weightedTotal: 82.5,
        rank: 1,
      },
    ],
    criteriaWeights: [
      { key: 'costEfficiency', label: 'Cost Efficiency', weight: 25, description: '' },
      { key: 'operationalImpact', label: 'Operational Impact', weight: 25, description: '' },
      { key: 'implementationFeasibility', label: 'Feasibility', weight: 20, description: '' },
      { key: 'riskResilience', label: 'Risk Resilience', weight: 15, description: '' },
      { key: 'timeToValue', label: 'Time to Value', weight: 15, description: '' },
    ],
    risks: [
      {
        id: 'risk-1',
        category: 'operational',
        affectedOption: 'Phased VFD Retrofit',
        title: 'Weekend installation delay',
        description: 'Vendor commissioning could overrun 48h window.',
        likelihood: 2,
        impact: 3,
        severityScore: 6,
        severityLevel: 'medium',
        mitigation: 'Pre-wire panel prior to scheduled weekend shutdown.',
      },
    ],
    recommendedOptionId: 'opt-1',
    recommendedOptionName: 'Phased VFD Retrofit',
    recommendationRationale: 'Meets Rs 10 Lakh cap and 90-day constraint with lowest downtime.',
    roadmapMilestones: [
      {
        phase: 'Phase 1',
        objective: 'Audit and procurement',
        duration: '3 weeks',
        deliverables: ['Vendor PO', 'Load baseline'],
      },
    ],
    proposedTasks: [
      {
        id: 'T-1',
        phase: 'Phase 1',
        title: 'Finalize VFD vendor PO',
        description: 'Issue purchase order for 2 VFD units.',
        priority: 'high',
        durationDays: 10,
        dependencies: [],
        ownerRole: 'Plant Engineer',
        deliverable: 'Signed PO',
      },
      {
        id: 'T-2',
        phase: 'Phase 2',
        title: 'Commission VFDs during weekend window',
        description: 'Install and test under load.',
        priority: 'critical',
        durationDays: 14,
        dependencies: ['T-1'],
        ownerRole: 'Electrical Lead',
        deliverable: 'Commissioning log',
      },
    ],
    successMetrics: [
      {
        metric: 'Peak kVA Demand',
        target: '-15%',
        measurementMethod: 'Utility meter log',
        timeframe: '90 days',
      },
    ],
    verificationFindings: {
      verdict: 'PASS',
      summary: 'No contradictions detected.',
      contradictions: [],
      unsupportedClaims: [],
      revisionApplied: false,
    },
    missingInformation: ['Exact harmonic filter rating'],
    scoringMethodologyNote: 'Deterministic weighted average.',
  };
}

async function startTestServer(repo: LocalFileRepository): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiRouter(repo));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

describe('Nirnay AI functional audit [MOCKED report fixtures, local repository]', () => {
  let tmpDir: string;
  let repo: LocalFileRepository;
  let baseUrl: string;
  let closeServer: () => Promise<void>;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nirnay-test-'));
    repo = new LocalFileRepository(tmpDir);
    const srv = await startTestServer(repo);
    baseUrl = srv.baseUrl;
    closeServer = srv.close;
  });

  afterEach(async () => {
    await closeServer();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Creates and validates decisions via POST /api/decisions', async () => {
    const invalidRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Only Title' }),
    });
    assert.equal(invalidRes.status, 400);

    const createRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: '  MSME Energy Efficiency\u0007  ',
        category: 'manufacturing',
        problemStatement: 'High diesel and peak tariff costs.',
        objectives: 'Cut electricity cost by 15%.',
        budgetConstraint: 'INR 10 Lakh',
        timelineConstraint: '90 days',
        availableResources: '2 plant engineers',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as DecisionRecord;
    assert.equal(created.title, 'MSME Energy Efficiency');
    assert.equal(created.status, 'draft');
    assert.equal(created.currentCycle, 1);
  });

  it('2. [MOCKED] Validates structured AI JSON parsing and rejects malformed payloads', () => {
    const fencedValid = '```json\n{"verdict":"PASS","count":2}\n```';
    const parsed = parseAndValidateStructuredJson(fencedValid, 'Test Agent', (data) => {
      const obj = data as { verdict?: string; count?: number };
      if (!obj.verdict || typeof obj.count !== 'number') {
        throw new Error('Missing fields');
      }
      return obj;
    });
    assert.equal(parsed.verdict, 'PASS');
    assert.equal(parsed.count, 2);

    assert.throws(
      () => parseAndValidateStructuredJson('   ', 'Test Agent', (d) => d),
      /returned an empty response/
    );
    assert.throws(
      () => parseAndValidateStructuredJson('{bad json', 'Test Agent', (d) => d),
      /returned invalid JSON output/
    );
    assert.throws(
      () =>
        parseAndValidateStructuredJson('{"options":[]}', 'Reasoning Agent', (d) => {
          const obj = d as { options?: unknown[] };
          if (!obj.options || obj.options.length < 2) {
            throw new Error('Reasoning Agent must produce at least 2 strategic options.');
          }
          return obj;
        }),
      /at least 2 strategic options/
    );
  });

  it('3. Computes deterministic weighted scoring, normalizes weights, and bounds risk resilience', () => {
    const rawWeights: CriteriaWeight[] = [
      { key: 'costEfficiency', label: 'Cost', weight: 50, description: '' },
      { key: 'operationalImpact', label: 'Impact', weight: 50, description: '' },
      { key: 'implementationFeasibility', label: 'Feasibility', weight: 40, description: '' },
      { key: 'riskResilience', label: 'Risk', weight: 30, description: '' },
      { key: 'timeToValue', label: 'Speed', weight: 30, description: '' },
    ];
    const normalized = normalizeWeights(rawWeights);
    const sum = normalized.reduce((acc, w) => acc + w.weight, 0);
    assert.ok(Math.abs(sum - 100) < 0.01);

    const sevLow = computeSeverityLevel(1, 3);
    assert.deepEqual(sevLow, { severityScore: 3, severityLevel: 'low' });
    const sevCrit = computeSeverityLevel(4, 5);
    assert.deepEqual(sevCrit, { severityScore: 20, severityLevel: 'critical' });

    const highRisks: RiskItem[] = [
      {
        id: 'r1',
        category: 'financial',
        affectedOption: 'Option A',
        title: 'Severe Overrun',
        description: 'High capex variance',
        likelihood: 4,
        impact: 4,
        severityScore: 16,
        severityLevel: 'critical',
        mitigation: 'Fixed-price contract',
      },
    ];

    const matrix = computeDeterministicMatrix(
      [
        {
          id: 'opt-low',
          name: 'Option Low',
          description: 'Lower scores',
          estimatedCost: '5L',
          estimatedTimeline: '30d',
          pros: [],
          cons: [],
          scores: {
            costEfficiency: 5,
            operationalImpact: 5,
            implementationFeasibility: 5,
            riskResilience: 5,
            timeToValue: 5,
          },
          justifications: {
            costEfficiency: '',
            operationalImpact: '',
            implementationFeasibility: '',
            riskResilience: '',
            timeToValue: '',
          },
        },
        {
          id: 'opt-high',
          name: 'Option High',
          description: 'Higher scores with elevated risk',
          estimatedCost: '9L',
          estimatedTimeline: '60d',
          pros: [],
          cons: [],
          scores: {
            costEfficiency: 9,
            operationalImpact: 8,
            implementationFeasibility: 8,
            riskResilience: 10, // Should be deterministically capped to 8 because avgRiskScore >= 15
            timeToValue: 8,
          },
          justifications: {
            costEfficiency: '',
            operationalImpact: '',
            implementationFeasibility: '',
            riskResilience: '',
            timeToValue: '',
          },
        },
      ],
      rawWeights,
      highRisks
    );

    assert.equal(matrix.recommendedOption.id, 'opt-high');
    assert.equal(matrix.alternatives[0].rank, 1);
    assert.equal(matrix.alternatives[1].rank, 2);
    assert.equal(matrix.alternatives[0].scores.riskResilience, 8);
    // (9/10)*25 + (8/10)*25 + (8/10)*20 + (8/10)*15 + (8/10)*15 = 22.5 + 20 + 16 + 12 + 12 = 82.5
    assert.equal(matrix.alternatives[0].weightedTotal, 82.5);
  });

  it('4. Parses CSV and TXT documents, sanitizes filenames, and rejects unsupported/empty files', async () => {
    assert.equal(sanitizeFilename('../../etc/passwd?bad.csv'), 'passwd_bad.csv');

    const csvDoc = await parseUploadedDocument({
      originalname: 'tariff_data.csv',
      mimetype: 'text/csv',
      size: 64,
      buffer: Buffer.from('month,kwh,cost\nJan,12000,96000\nFeb,12500,101000', 'utf8'),
    });
    assert.equal(csvDoc.fileType, 'csv');
    assert.equal(csvDoc.rowCount, 2);
    assert.match(csvDoc.extractedText, /Header: month,kwh,cost/);

    const txtDoc = await parseUploadedDocument({
      originalname: 'notes.txt',
      mimetype: 'text/plain',
      size: 32,
      buffer: Buffer.from('Boiler maintenance due next month.', 'utf8'),
    });
    assert.equal(txtDoc.fileType, 'txt');
    assert.match(txtDoc.extractedText, /Boiler maintenance/);

    await assert.rejects(
      () =>
        parseUploadedDocument({
          originalname: 'payload.exe',
          mimetype: 'application/octet-stream',
          size: 10,
          buffer: Buffer.from('MZ'),
        }),
      /Unsupported file format/
    );

    await assert.rejects(
      () =>
        parseUploadedDocument({
          originalname: 'blank.txt',
          mimetype: 'text/plain',
          size: 3,
          buffer: Buffer.from('   \n  ', 'utf8'),
        }),
      /no readable text/
    );
  });

  it('5. Enforces valid approval state transitions and blocks re-running approved/rejected decisions', async () => {
    const createRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Transition Guard Decision',
        category: 'msme_operations',
        problemStatement: 'Test state transitions.',
        objectives: 'Verify lockouts.',
      }),
    });
    const decision = (await createRes.json()) as DecisionRecord;

    // Cannot approve a draft without report
    const draftApprove = await fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approved', comment: 'Try approving draft' }),
    });
    assert.equal(draftApprove.status, 400);

    // Attach report while leaving status as 'failed' -> must reject with 409
    await repo.saveReport(decision.id, createSampleReport(decision.id));
    await repo.updateDecision(decision.id, { status: 'failed' });

    const failedApprove = await fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approved', comment: 'Try approving failed' }),
    });
    assert.equal(failedApprove.status, 409);

    // Move to pending_approval -> approve succeeds
    await repo.updateDecision(decision.id, { status: 'pending_approval' });
    const okApprove = await fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approved', comment: 'Signed off by CFO' }),
    });
    assert.equal(okApprove.status, 200);

    // Re-approving an already approved decision must fail with 409
    const secondApprove = await fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approved', comment: 'Duplicate approval' }),
    });
    assert.equal(secondApprove.status, 409);

    // Re-running analysis on an approved decision must fail with 409
    const rerunApproved = await fetch(`${baseUrl}/api/decisions/${decision.id}/run`, {
      method: 'POST',
    });
    assert.equal(rerunApproved.status, 409);
  });

  it('6. Prevents duplicate tasks under concurrent POST /api/decisions/:id/approve calls', async () => {
    const createRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Concurrent Approval Race Test',
        category: 'manufacturing',
        problemStatement: 'Verify idempotent locking under concurrent approvals.',
        objectives: 'Generate exact task count once.',
      }),
    });
    const decision = (await createRes.json()) as DecisionRecord;
    const report = createSampleReport(decision.id);
    await repo.saveReport(decision.id, report);
    await repo.updateDecision(decision.id, { status: 'pending_approval' });

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'approved',
            comment: `Concurrent click #${idx + 1}`,
          }),
        })
      )
    );

    const statuses = responses.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 1);
    assert.equal(statuses.filter((s) => s === 409).length, 4);

    const tasksRes = await fetch(`${baseUrl}/api/tasks?decisionId=${decision.id}`);
    const tasks = (await tasksRes.json()) as unknown[];
    assert.equal(tasks.length, report.proposedTasks.length);
  });

  it('7. Returns clear 404/400 errors for missing entities and invalid criteriaWeights', async () => {
    const notFound = await fetch(`${baseUrl}/api/decisions/non-existent-id`);
    assert.equal(notFound.status, 404);

    const badWeights = await fetch(`${baseUrl}/api/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        criteriaWeights: [
          { key: 'unknownKey', label: 'Bad', weight: 20, description: '' },
          { key: 'operationalImpact', label: 'Impact', weight: 20, description: '' },
          { key: 'implementationFeasibility', label: 'Feas', weight: 20, description: '' },
          { key: 'riskResilience', label: 'Risk', weight: 20, description: '' },
          { key: 'timeToValue', label: 'Time', weight: 20, description: '' },
        ],
      }),
    });
    assert.equal(badWeights.status, 400);

    const badTask = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decisionId: 'missing-id', title: 'Manual task' }),
    });
    assert.equal(badTask.status, 400);
  });

  it('8. Fails explicitly with HTTP 503 when GEMINI_API_KEY is missing (never fabricates AI outputs)', async () => {
    const previousKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const createRes = await fetch(`${baseUrl}/api/decisions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Missing API Key Check',
          category: 'technology',
          problemStatement: 'Check missing key behavior.',
          objectives: 'Expect explicit 503 error.',
        }),
      });
      const decision = (await createRes.json()) as DecisionRecord;

      const runRes = await fetch(`${baseUrl}/api/decisions/${decision.id}/run`, {
        method: 'POST',
      });
      assert.equal(runRes.status, 503);
      const body = (await runRes.json()) as { error: string };
      assert.match(body.error, /GEMINI_API_KEY/);
    } finally {
      if (previousKey !== undefined) {
        process.env.GEMINI_API_KEY = previousKey;
      }
    }
  });

  it('9. Enforces sliding-window rate limits with HTTP 429', () => {
    const limiter = createRateLimiter({
      windowMs: 60000,
      maxRequests: 3,
      message: 'Rate limit exceeded',
    });

    const invoke = () => {
      let nextCalled = false;
      let statusCode = 200;
      let jsonBody: unknown;
      const req = { ip: '127.0.0.9', socket: { remoteAddress: '127.0.0.9' } } as express.Request;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(payload: unknown) {
          jsonBody = payload;
          return this;
        },
      } as unknown as express.Response;
      limiter(req, res, () => {
        nextCalled = true;
      });
      return { nextCalled, statusCode, jsonBody };
    };

    assert.equal(invoke().nextCalled, true);
    assert.equal(invoke().nextCalled, true);
    assert.equal(invoke().nextCalled, true);

    const fourth = invoke();
    assert.equal(fourth.nextCalled, false);
    assert.equal(fourth.statusCode, 429);
    assert.deepEqual(fourth.jsonBody, {
      error: 'Rate limit exceeded',
      retryAfterSeconds: 60,
    });
  });

  it('10. Records accurate audit log entries across decision creation, approval, and task updates', async () => {
    const createRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Audit Trail Verification',
        category: 'sustainability',
        problemStatement: 'Track full lifecycle in audit logs.',
        objectives: 'Verify immutable audit events.',
      }),
    });
    const decision = (await createRes.json()) as DecisionRecord;

    await repo.saveReport(decision.id, createSampleReport(decision.id));
    await repo.updateDecision(decision.id, { status: 'pending_approval' });

    const approveRes = await fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'approved',
        comment: 'Approved for audit log check',
        reviewerName: 'Audit Reviewer',
      }),
    });
    assert.equal(approveRes.status, 200);

    const tasksRes = await fetch(`${baseUrl}/api/tasks?decisionId=${decision.id}`);
    const tasks = (await tasksRes.json()) as Array<{ id: string }>;
    assert.equal(tasks.length, 2);

    const patchRes = await fetch(`${baseUrl}/api/tasks/${tasks[0].id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(patchRes.status, 200);

    const logsRes = await fetch(`${baseUrl}/api/audit-logs?limit=20`);
    const logs = (await logsRes.json()) as Array<{ action: string; actor: string; details: string }>;
    const actions = logs.map((l) => l.action);

    assert.ok(actions.includes('DECISION_CREATED'));
    assert.ok(actions.includes('DECISION_APPROVED'));
    assert.ok(actions.includes('TASKS_GENERATED'));
    assert.ok(actions.includes('TASK_UPDATED'));
  });

  it('11. Records the supplied reviewer name in the offline workspace', async () => {
    const createRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Auth Identity Verification Decision',
        category: 'finance',
        problemStatement: 'Verify reviewer identity cannot be spoofed.',
        objectives: 'Ensure verified identity binding.',
      }),
    });
    const decision = (await createRes.json()) as DecisionRecord;
    await repo.saveReport(decision.id, createSampleReport(decision.id));
    await repo.updateDecision(decision.id, { status: 'pending_approval' });

    // The standalone local repository accepts reviewer labels for offline use.
    const approveRes = await fetch(`${baseUrl}/api/decisions/${decision.id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'approved',
        comment: 'Signed off with custom identity request',
        reviewerName: 'Custom Named Lead',
      }),
    });
    assert.equal(approveRes.status, 200);
    const data = (await approveRes.json()) as { approval: { reviewerName: string } };
    assert.equal(data.approval.reviewerName, 'Custom Named Lead');
  });

  it('12. Rejects unauthorized attempts to manipulate tasks on unapproved decisions', async () => {
    const createRes = await fetch(`${baseUrl}/api/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Unapproved Decision Task Lockout',
        category: 'technology',
        problemStatement: 'Test task authorization boundary.',
        objectives: 'Prevent rogue task insertion before approval.',
      }),
    });
    const decision = (await createRes.json()) as DecisionRecord;

    const taskRes = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decisionId: decision.id,
        title: 'Unauthorized premature task',
      }),
    });
    assert.equal(taskRes.status, 400);
    const body = (await taskRes.json()) as { error: string };
    assert.match(body.error, /explicitly approved/);
  });
  it('persists theme changes and exports uploaded evidence and the recorded report', async () => {
    const form = new FormData();
    form.append('file', new Blob(['cost,units\n400,2'], { type: 'text/csv' }), 'audit-evidence.csv');
    const upload = await fetch(baseUrl + '/api/documents/upload', { method: 'POST', body: form });
    assert.equal(upload.status, 201);
    const document = await upload.json();
    assert.equal(document.rowCount, 1);
    const saved = await fetch(baseUrl + '/api/profile', { method: 'PATCH',
      headers: { 'Content-Type':'application/json' }, body: JSON.stringify({ defaultTheme:'light' }) });
    assert.equal(saved.status, 200);
    const workspace = await (await fetch(baseUrl + '/api/workspace')).json() as { profile: { defaultTheme: string }; documents: { id: string }[] };
    assert.equal(workspace.profile.defaultTheme, 'light');
    assert.ok(workspace.documents.some(d => d.id === document.id));
    const response = await fetch(baseUrl + '/api/decisions', { method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'Export fixture', problemStatement:'Compare', objectives:'Evaluate'}) });
    const decision = await response.json();
    const report = createSampleReport(decision.id);
    await repo.saveReport(decision.id, report);
    const exported = await (await fetch(baseUrl + '/api/export')).json();
    assert.deepEqual(exported.decisions[0].report, report);
    const markdown = reportToMarkdown(decision, report);
    assert.ok(markdown.includes(report.executiveSummary) && markdown.includes(report.recommendedOptionName));
  });

});
