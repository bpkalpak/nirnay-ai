import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LocalFileRepository } from '../server/storage/localFileRepository.js';
import { runDecisionPipeline } from '../server/ai/orchestrator.js';

type Schema = { type: string; properties?: Record<string, Schema>; items?: Schema; enum?: string[] };

function fixture(schema: Schema, field: string, index = 0): unknown {
  switch (schema.type.toUpperCase()) {
    case 'OBJECT': return Object.fromEntries(Object.entries(schema.properties || {}).map(([key, value]) =>
      [key, fixture(value, key, index)]));
    case 'ARRAY': return [0, 1].map(i => fixture(schema.items!, field, i));
    case 'NUMBER':
    case 'INTEGER': return 3;
    case 'BOOLEAN': return false;
    default: return field === 'verdict' ? 'PASS' : schema.enum?.[0] || `${field} ${index}`;
  }
}

it('[MOCKED Gemini HTTP] runs six SDK-backed agent stages, scores, stores a report and generates tasks on approval', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'nirnay-pipeline-'));
  const originalKey = process.env.GEMINI_API_KEY;
  try {
    process.env.GEMINI_API_KEY = 'offline-test-placeholder';
    let calls = 0;
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, options?: RequestInit) => {
      const request = new Request(input, options);
      assert.equal(new URL(request.url).hostname, 'generativelanguage.googleapis.com');
      const body = await request.json();
      calls++;
      const output = fixture(body.generationConfig.responseSchema, 'root');
      return Response.json({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(output) }] }, finishReason: 'STOP' }] });
    });
    const repo = new LocalFileRepository(dir);
    const id = randomUUID();
    const now = new Date().toISOString();
    await repo.createDecision({ id, title:'Test plan', category:'manufacturing', problemStatement:'Test tradeoffs',
      objectives:'Compare options', budgetConstraint:'Limited', timelineConstraint:'One month', availableResources:'Team',
      documentIds:[], isIllustrativeSample:false, status:'draft', currentCycle:1, createdAt:now, updatedAt:now, agentRuns:[], approvals:[] });
    await runDecisionPipeline(repo, id);
    const decision = await repo.getDecision(id);
    assert.equal(decision?.status, 'pending_approval', decision?.lastError);
    assert.equal(calls, 6);
    assert.equal(new Set(decision.agentRuns.filter(r => r.status === 'completed').map(r => r.agentRole)).size, 6);
    assert.ok(decision.report?.alternatives.length);
    assert.equal((await repo.listTasks(id)).length, 0);
    const reviewed = await repo.recordApprovalDecision({decisionId:id, action:'approved', reviewerName:'Test owner', reviewerRole:'Owner', comment:'Reviewed'});
    assert.equal(reviewed.generatedTasksCount, decision.report.proposedTasks.length);
  } finally {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    await rm(dir, { recursive:true, force:true });
  }
});
