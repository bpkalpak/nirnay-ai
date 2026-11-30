import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import type {
  AgentRole,
  AgentRunRecord,
  DecisionRecord,
  DecisionReport,
  KnowledgeDocument,
} from '../../src/types/nirnay.js';
import type { DataRepository } from '../storage/repository.js';
import {
  runOrchestratorAgent,
  runPlanningAgent,
  runReasoningAgent,
  runResearchAgent,
  runRiskAgent,
  runVerificationAgent,
  type PlanningOutput,
  type ReasoningOutput,
  type VerificationOutput,
} from './agents.js';
import { computeDeterministicMatrix } from './scoring.js';

export const orchestrationEvents = new EventEmitter();
orchestrationEvents.setMaxListeners(100);

const activeRuns = new Set<string>();

function emitProgress(decisionId: string, payload: unknown): void {
  orchestrationEvents.emit(`decision:${decisionId}`, payload);
}

async function executeAgentStep<T>(params: {
  repo: DataRepository;
  decisionId: string;
  agentRole: AgentRole;
  cycle: number;
  existingRuns?: AgentRunRecord[];
  fn: () => Promise<T>;
  summarize: (result: T) => string;
}): Promise<T> {
  const { repo, decisionId, agentRole, cycle, existingRuns, fn, summarize } = params;
  const cached = existingRuns?.find(
    (r) =>
      r.agentRole === agentRole &&
      r.cycle === cycle &&
      r.status === 'completed' &&
      Boolean(r.structuredOutput)
  );
  if (cached?.structuredOutput) {
    return cached.structuredOutput as unknown as T;
  }

  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  const runningRecord: AgentRunRecord = {
    id: randomUUID(),
    decisionId,
    agentRole,
    cycle,
    status: 'running',
    startedAt,
    summary: `Executing ${agentRole} agent (cycle ${cycle})...`,
  };

  await repo.upsertAgentRun(decisionId, runningRecord);
  emitProgress(decisionId, { type: 'agent_update', run: runningRecord });

  try {
    const result = await fn();
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startMs;

    const completedRecord: AgentRunRecord = {
      ...runningRecord,
      status: 'completed',
      completedAt,
      durationMs,
      summary: summarize(result),
      structuredOutput: result as unknown as Record<string, unknown>,
    };

    await repo.upsertAgentRun(decisionId, completedRecord);
    emitProgress(decisionId, { type: 'agent_update', run: completedRecord });
    return result;
  } catch (err) {
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startMs;
    const message = err instanceof Error ? err.message : String(err);

    const failedRecord: AgentRunRecord = {
      ...runningRecord,
      status: 'failed',
      completedAt,
      durationMs,
      summary: `${agentRole} agent encountered an error.`,
      error: message,
    };

    await repo.upsertAgentRun(decisionId, failedRecord);
    emitProgress(decisionId, { type: 'agent_update', run: failedRecord });
    throw err;
  }
}

export function hasPipelineCapacity(): boolean {
  return activeRuns.size < 2;
}

export function isDecisionRunning(decisionId: string): boolean {
  return activeRuns.has(decisionId);
}

export async function runDecisionPipeline(
  repo: DataRepository,
  decisionId: string
): Promise<void> {
  if (activeRuns.has(decisionId)) {
    return;
  }
  activeRuns.add(decisionId);
  let claimed = false;

  try {
    const decision = await repo.getDecision(decisionId);
    if (!decision) {
      throw new Error('Decision not found.');
    }

    const profile = await repo.getProfile();
    const allDocs = await repo.listDocuments();
    const selectedDocs: KnowledgeDocument[] = allDocs.filter((d) =>
      decision.documentIds.includes(d.id)
    );

    const isHumanRevisionRerun = decision.status === 'revision_requested';
    const latestRevisionComment = decision.approvals.find((a) => a.action === 'revision_requested')?.comment;

    // Preserve previously completed runs only when retrying a failed pipeline (not on human-requested revision)
    const previousCompleted = isHumanRevisionRerun
      ? []
      : decision.agentRuns.filter(
          (r) => r.status === 'completed' && Boolean(r.structuredOutput)
        );

    const roles: AgentRole[] = [
      'orchestrator',
      'research',
      'reasoning',
      'risk',
      'planning',
      'verification',
    ];
    const initialRuns: AgentRunRecord[] = roles.map((role) => {
      const done = previousCompleted.find((r) => r.agentRole === role && r.cycle === 1);
      if (done) return done;
      return {
        id: randomUUID(),
        decisionId,
        agentRole: role,
        cycle: 1,
        status: 'pending',
        summary: 'Waiting for upstream agent outputs.',
      };
    });

    await repo.updateDecision(decisionId, {
      status: 'analyzing',
      currentCycle: 1,
      agentRuns: initialRuns,
      report: isHumanRevisionRerun ? undefined : decision.report,
      lastError: undefined,
    });
    claimed = true;
    emitProgress(decisionId, { type: 'pipeline_started', decisionId, cycle: 1 });

    // 1. AI Orchestrator
    const orchestratorOutput = await executeAgentStep({
      repo,
      decisionId,
      agentRole: 'orchestrator',
      cycle: 1,
      existingRuns: previousCompleted,
      fn: () => runOrchestratorAgent(decision, selectedDocs, latestRevisionComment),
      summarize: (res) =>
        `Decomposed problem into ${res.subQuestions.length} sub-questions and ${res.keyConstraints.length} constraints.`,
    });

    // 2. Research Agent
    const researchOutput = await executeAgentStep({
      repo,
      decisionId,
      agentRole: 'research',
      cycle: 1,
      existingRuns: previousCompleted,
      fn: () => runResearchAgent(decision, selectedDocs, orchestratorOutput),
      summarize: (res) =>
        `Extracted ${res.evidence.length} evidence items, ${res.assumptions.length} assumptions, and ${res.missingInformation.length} information gaps.`,
    });

    // 3. Reasoning & Risk Agents (Executed in Parallel)
    const parallel = await Promise.allSettled([
      executeAgentStep({
        repo,
        decisionId,
        agentRole: 'reasoning',
        cycle: 1,
        existingRuns: previousCompleted,
        fn: () => runReasoningAgent(decision, orchestratorOutput, researchOutput),
        summarize: (res) =>
          `Formulated and scored ${res.options.length} strategic alternatives across ${profile.criteriaWeights.length} criteria.`,
      }),
      executeAgentStep({
        repo,
        decisionId,
        agentRole: 'risk',
        cycle: 1,
        existingRuns: previousCompleted,
        fn: () => runRiskAgent(decision, orchestratorOutput, researchOutput),
        summarize: (res) =>
          `Identified ${res.risks.length} operational, financial, technical, and implementation risks.`,
      }),
    ]);

    const [reasoningStep, riskStep] = parallel;
    if (reasoningStep.status === 'rejected') throw reasoningStep.reason;
    if (riskStep.status === 'rejected') throw riskStep.reason;
    const reasoningCycle1 = reasoningStep.value;
    const riskOutput = riskStep.value;
    let finalReasoning: ReasoningOutput = reasoningCycle1;
    let matrix = computeDeterministicMatrix(
      finalReasoning.options,
      profile.criteriaWeights,
      riskOutput.risks
    );

    // 4. Planning Agent
    let finalPlanning: PlanningOutput = await executeAgentStep({
      repo,
      decisionId,
      agentRole: 'planning',
      cycle: 1,
      existingRuns: previousCompleted,
      fn: () =>
        runPlanningAgent(
          decision,
          researchOutput,
          matrix.recommendedOption.name,
          matrix.recommendedOption.description,
          riskOutput
        ),
      summarize: (res) =>
        `Built ${res.roadmapMilestones.length}-phase roadmap with ${res.proposedTasks.length} actionable tasks and ${res.successMetrics.length} KPIs.`,
    });

    // 5. Verification Agent (Cycle 1)
    let verificationResult: VerificationOutput = await executeAgentStep({
      repo,
      decisionId,
      agentRole: 'verification',
      cycle: 1,
      existingRuns: previousCompleted,
      fn: () =>
        runVerificationAgent({
          decision,
          research: researchOutput,
          reasoning: finalReasoning,
          risk: riskOutput,
          planning: finalPlanning,
          cycle: 1,
        }),
      summarize: (res) =>
        res.verdict === 'PASS'
          ? 'Verification passed with no material contradictions.'
          : `Revision requested: ${res.contradictions.length} contradictions, ${res.unsupportedClaims.length} unsupported claims.`,
    });

    let revisionApplied = false;

    // 6. Optional Single Automatic Revision Cycle (Maximum 1 cycle to bound API usage)
    if (
      verificationResult.verdict === 'REVISION_REQUIRED' &&
      profile.enableAutoRevision
    ) {
      revisionApplied = true;
      await repo.updateDecision(decisionId, { currentCycle: 2 });
      emitProgress(decisionId, { type: 'revision_cycle_started', decisionId, cycle: 2 });

      const critique = [
        verificationResult.summary,
        verificationResult.revisionInstructions,
        ...verificationResult.contradictions,
        ...verificationResult.unsupportedClaims,
      ]
        .filter(Boolean)
        .join('\n- ');

      finalReasoning = await executeAgentStep({
        repo,
        decisionId,
        agentRole: 'reasoning',
        cycle: 2,
        existingRuns: previousCompleted,
        fn: () => runReasoningAgent(decision, orchestratorOutput, researchOutput, critique),
        summarize: (res) =>
          `Revised ${res.options.length} strategic options addressing verification critique.`,
      });

      matrix = computeDeterministicMatrix(
        finalReasoning.options,
        profile.criteriaWeights,
        riskOutput.risks
      );

      finalPlanning = await executeAgentStep({
        repo,
        decisionId,
        agentRole: 'planning',
        cycle: 2,
        existingRuns: previousCompleted,
        fn: () =>
          runPlanningAgent(
            decision,
            researchOutput,
            matrix.recommendedOption.name,
            matrix.recommendedOption.description,
            riskOutput,
            critique
          ),
        summarize: (res) =>
          `Revised implementation roadmap (${res.proposedTasks.length} tasks) after verification feedback.`,
      });

      verificationResult = await executeAgentStep({
        repo,
        decisionId,
        agentRole: 'verification',
        cycle: 2,
        existingRuns: previousCompleted,
        fn: () =>
          runVerificationAgent({
            decision,
            research: researchOutput,
            reasoning: finalReasoning,
            risk: riskOutput,
            planning: finalPlanning,
            cycle: 2,
          }),
        summarize: (res) =>
          `Post-revision verification verdict: ${res.verdict}.`,
      });
    }

    // Merge missing information without duplicates
    const missingSet = new Set<string>([
      ...orchestratorOutput.missingInformation,
      ...researchOutput.missingInformation,
    ]);

    const report: DecisionReport = {
      decisionId,
      generatedAt: new Date().toISOString(),
      executiveSummary: `${finalReasoning.executiveAngle} Based on deterministic weighted scoring across ${matrix.normalizedWeights.length} criteria, "${matrix.recommendedOption.name}" ranked #1 with a weighted score of ${matrix.recommendedOption.weightedTotal}/100.`,
      problemDefinition: orchestratorOutput.problemSummary,
      availableEvidence: researchOutput.evidence,
      assumptions: researchOutput.assumptions,
      alternatives: matrix.alternatives,
      criteriaWeights: matrix.normalizedWeights,
      risks: riskOutput.risks,
      recommendedOptionId: matrix.recommendedOption.id,
      recommendedOptionName: matrix.recommendedOption.name,
      recommendationRationale: `${finalReasoning.tradeoffSummary}\n\n${finalPlanning.planningSummary}`,
      roadmapMilestones: finalPlanning.roadmapMilestones,
      proposedTasks: finalPlanning.proposedTasks,
      successMetrics: finalPlanning.successMetrics,
      verificationFindings: {
        verdict: verificationResult.verdict,
        summary: verificationResult.summary,
        contradictions: verificationResult.contradictions,
        unsupportedClaims: verificationResult.unsupportedClaims,
        revisionApplied,
        revisionNotes: revisionApplied ? verificationResult.revisionInstructions : undefined,
      },
      missingInformation: Array.from(missingSet),
      scoringMethodologyNote: matrix.methodologyNote,
    };

    await repo.saveReport(decisionId, report);
    await repo.appendAuditLog({
      entityType: 'decision',
      entityId: decisionId,
      action: 'ANALYSIS_COMPLETED',
      actor: 'Multi-Agent Orchestrator',
      details: `Completed multi-agent analysis for "${decision.title}". Top ranked option: ${matrix.recommendedOption.name} (${matrix.recommendedOption.weightedTotal}/100).`,
    });

    await repo.updateDecision(decisionId, {
      status: 'pending_approval',
      lastError: undefined,
    });
    emitProgress(decisionId, {
      type: 'pipeline_completed',
      decisionId,
      status: 'pending_approval',
    });
  } catch (err) {
    if (!claimed) throw err;
    const message = err instanceof Error ? err.message : String(err);
    await repo.updateDecision(decisionId, {
      status: 'failed',
      lastError: message,
    });
    await repo.appendAuditLog({
      entityType: 'decision',
      entityId: decisionId,
      action: 'ANALYSIS_FAILED',
      actor: 'Multi-Agent Orchestrator',
      details: `Analysis failed: ${message}`,
    });
    emitProgress(decisionId, {
      type: 'pipeline_failed',
      decisionId,
      error: message,
    });
  } finally {
    activeRuns.delete(decisionId);
  }
}
