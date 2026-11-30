import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileBarChart2,
  RotateCcw,
} from 'lucide-react';
import type { AgentRole, AgentRunRecord, AgentRunStatus, DecisionRecord } from '../types/nirnay';
import { AgentStatusLabel, DecisionStatusLabel, formatDuration } from '../components/StatusText';
import { api, getApiAuthToken } from '../services/api';

interface AgentWorkspacePageProps {
  decisions: DecisionRecord[];
  selectedDecisionId: string | null;
  onSelectDecision: (id: string) => void;
  onDecisionUpdated: () => Promise<void>;
  onOpenReport: (decisionId: string) => void;
  onOpenStudio: () => void;
}

const AGENT_METADATA: Record<
  AgentRole,
  { title: string; roleDescription: string; stage: string }
> = {
  orchestrator: {
    title: 'AI Orchestrator',
    roleDescription: 'Problem decomposition, constraint extraction, and agent directives.',
    stage: '01 · Decomposition',
  },
  research: {
    title: 'Research Agent',
    roleDescription: 'Fact extraction from user inputs and attached Knowledge Base files.',
    stage: '02 · Evidence',
  },
  reasoning: {
    title: 'Reasoning Agent',
    roleDescription: 'Strategic alternatives, trade-off evaluation, and criterion scoring.',
    stage: '03A · Parallel Options',
  },
  risk: {
    title: 'Risk Agent',
    roleDescription: 'Financial, operational, technical, and implementation risk matrix.',
    stage: '03B · Parallel Risk',
  },
  planning: {
    title: 'Planning Agent',
    roleDescription: 'Phased roadmap, task breakdown, dependencies, and success metrics.',
    stage: '04 · Roadmap',
  },
  verification: {
    title: 'Verification Agent',
    roleDescription: 'Cross-checking claims, spotting contradictions, and gating revisions.',
    stage: '05 · Verification',
  },
};

const AGENT_ORDER: AgentRole[] = [
  'orchestrator',
  'research',
  'reasoning',
  'risk',
  'planning',
  'verification',
];

function nodeBorderClass(status: AgentRunStatus): string {
  switch (status) {
    case 'running':
      return 'border-blue-500 bg-blue-500/10';
    case 'completed':
      return 'border-emerald-500/70 bg-emerald-500/10';
    case 'failed':
      return 'border-rose-500/70 bg-rose-500/10';
    default:
      return 'liquid-glass-control';
  }
}

function FormattedAgentOutput({ output }: { output: Record<string, unknown> }) {
  const [showRaw, setShowRaw] = useState(false);

  if (showRaw) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setShowRaw(false)}
          className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
        >
          Switch to Summary View
        </button>
        <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-60">
          {JSON.stringify(output, null, 2)}
        </pre>
      </div>
    );
  }

  const entries = Object.entries(output).slice(0, 6);

  return (
    <div className="space-y-2.5">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowRaw(true)}
          className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-500 cursor-pointer"
        >
          View Raw JSON
        </button>
      </div>
      <div className="space-y-2 text-xs">
        {entries.map(([key, val]) => (
          <div
            key={key}
            className="p-2.5 rounded-lg liquid-glass-control"
          >
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {key}
            </div>
            {Array.isArray(val) ? (
              <div className="mt-1 text-slate-700 dark:text-slate-200">
                {val.length} item{val.length === 1 ? '' : 's'}
                {val.length > 0 && typeof val[0] === 'string' && (
                  <ul className="mt-1 space-y-0.5 list-disc list-inside text-[11px] text-slate-600 dark:text-slate-300">
                    {(val as string[]).slice(0, 3).map((item, idx) => (
                      <li key={idx} className="truncate">
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : typeof val === 'object' && val !== null ? (
              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono truncate">
                {Object.keys(val as Record<string, unknown>).join(', ')}
              </div>
            ) : (
              <div className="mt-1 text-slate-700 dark:text-slate-200 leading-relaxed line-clamp-3">
                {String(val)}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AgentWorkspacePage({
  decisions,
  selectedDecisionId,
  onSelectDecision,
  onDecisionUpdated,
  onOpenReport,
  onOpenStudio,
}: AgentWorkspacePageProps) {
  const [liveDecision, setLiveDecision] = useState<DecisionRecord | null>(null);
  const [expandedRunKey, setExpandedRunKey] = useState<string | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeId = selectedDecisionId ?? decisions[0]?.id ?? null;

  useEffect(() => {
    if (!activeId) {
      setLiveDecision(null);
      return;
    }

    const fromProps = decisions.find((d) => d.id === activeId) ?? null;
    setLiveDecision(fromProps);
    setInterrupted(false);

    let isCancelled = false;
    const abortController = new AbortController();

    async function streamOrPollEvents() {
      const token = getApiAuthToken();
      const headers: Record<string, string> = {
        Accept: 'text/event-stream',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      try {
        const response = await fetch(`/api/decisions/${encodeURIComponent(activeId)}/events`, {
          headers,
          signal: abortController.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error('Stream unavailable.');
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!isCancelled) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() ?? '';

          for (const block of lines) {
            const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
            if (!dataLine) continue;

            try {
              const payload = JSON.parse(dataLine.slice(6).trim()) as {
                type: string;
                decision?: DecisionRecord;
                interrupted?: boolean;
                run?: AgentRunRecord;
              };

              if (payload.type === 'snapshot' && payload.decision) {
                setLiveDecision(payload.decision);
                setInterrupted(Boolean(payload.interrupted));
              } else if (payload.type === 'agent_update' && payload.run) {
                const updatedRun = payload.run;
                setLiveDecision((prev) => {
                  if (!prev || prev.id !== activeId) return prev;
                  const idx = prev.agentRuns.findIndex(
                    (r) => r.agentRole === updatedRun.agentRole && r.cycle === updatedRun.cycle
                  );
                  const nextRuns = [...prev.agentRuns];
                  if (idx >= 0) {
                    nextRuns[idx] = updatedRun;
                  } else {
                    nextRuns.push(updatedRun);
                  }
                  return {
                    ...prev,
                    status: 'analyzing',
                    agentRuns: nextRuns,
                  };
                });
              } else if (payload.type === 'revision_cycle_started') {
                setLiveDecision((prev) => (prev ? { ...prev, currentCycle: 2 } : prev));
              } else if (
                payload.type === 'pipeline_started' ||
                payload.type === 'pipeline_completed' ||
                payload.type === 'pipeline_failed'
              ) {
                void api.getDecision(activeId).then((fresh) => {
                  if (!isCancelled) setLiveDecision(fresh);
                });
                if (payload.type === 'pipeline_completed' || payload.type === 'pipeline_failed') {
                  void onDecisionUpdated();
                }
              }
            } catch {
              // Ignore malformed chunks
            }
          }
        }
      } catch {
        // An interrupted stream resumes from the persisted decision snapshot.
      }
      while (!isCancelled) {
        try {
          const fresh = await api.getDecision(activeId);
          if (isCancelled) return;
          setLiveDecision(fresh);
          if (fresh.status !== 'analyzing' && fresh.status !== 'draft') {
            await onDecisionUpdated();
            return;
          }
        } catch { /* Retry on transient network errors. */ }
        await new Promise(resolve => setTimeout(resolve, 4000));
      }
    }

    void streamOrPollEvents();

    return () => {
      isCancelled = true;
      abortController.abort();
    };
  }, [activeId]);

  const handleRetry = async () => {
    if (!liveDecision) return;
    setActionError(null);
    setRetrying(true);
    try {
      await api.retryDecision(liveDecision.id);
      setInterrupted(false);
      const fresh = await api.getDecision(liveDecision.id);
      setLiveDecision(fresh);
      await onDecisionUpdated();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to retry execution.');
    } finally {
      setRetrying(false);
    }
  };

  if (!liveDecision) {
    return (
      <div className="p-12 rounded-xl nirnay-surface text-center">
        <Cpu className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          No Active Multi-Agent Pipeline
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Create and launch a decision in Decision Studio to monitor live agent orchestration, timelines, and structured outputs.
        </p>
        <button
          type="button"
          onClick={onOpenStudio}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
        >
          Go to Decision Studio
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const latestByRole = new Map<AgentRole, AgentRunRecord>();
  for (const run of liveDecision.agentRuns) {
    const existing = latestByRole.get(run.agentRole);
    if (!existing || run.cycle >= existing.cycle) {
      latestByRole.set(run.agentRole, run);
    }
  }

  const orderedTimeline = [...liveDecision.agentRuns].sort((a, b) => {
    if (a.cycle !== b.cycle) return a.cycle - b.cycle;
    return AGENT_ORDER.indexOf(a.agentRole) - AGENT_ORDER.indexOf(b.agentRole);
  });

  const getStatus = (role: AgentRole): AgentRunStatus =>
    latestByRole.get(role)?.status ?? 'pending';

  return (
    <div className="space-y-6">
      {/* Decision Selector & Controls */}
      <div className="p-5 rounded-xl nirnay-surface flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Select decision workflow"
              value={liveDecision.id}
              onChange={(e) => onSelectDecision(e.target.value)}
              className="max-w-md px-3 py-1.5 rounded-lg text-sm font-medium liquid-glass-control text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              {decisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            <DecisionStatusLabel status={liveDecision.status} />
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Cycle {liveDecision.currentCycle}/2 max
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 truncate">
            Budget: {liveDecision.budgetConstraint} · Timeline: {liveDecision.timelineConstraint}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(liveDecision.status === 'failed' || liveDecision.status === 'draft' || liveDecision.status === 'revision_requested' || interrupted) && (
            <button
              type="button"
              onClick={handleRetry}
              disabled={retrying}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {liveDecision.status === 'failed' || interrupted ? 'Resume / Retry Pipeline' : 'Run Analysis'}
            </button>
          )}
          {liveDecision.report && (
            <button
              type="button"
              onClick={() => onOpenReport(liveDecision.id)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              Open Decision Report
            </button>
          )}
        </div>
      </div>

      {(actionError || liveDecision.lastError) && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 backdrop-blur-md flex items-start justify-between gap-4"
        >
          <div className="flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Pipeline Execution Error</p>
              <p className="mt-1">{actionError ?? liveDecision.lastError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="px-3 py-1.5 rounded-lg text-xs font-medium liquid-glass-btn-rose text-rose-700 dark:text-rose-200 shrink-0 cursor-pointer"
          >
            Resume / Retry
          </button>
        </div>
      )}

      {/* Visual Pipeline Topology Strip */}
      <section className="p-5 rounded-xl nirnay-surface space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Execution Topology
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Reasoning & Risk run in parallel · Verification triggers max 1 revision cycle if needed
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px] grid grid-cols-5 items-center gap-3">
            <div className={`p-3 rounded-lg border ${nodeBorderClass(getStatus('orchestrator'))}`}>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">01</div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                Orchestrator
              </div>
              <div className="mt-1">
                <AgentStatusLabel status={getStatus('orchestrator')} />
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${nodeBorderClass(getStatus('research'))}`}>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">02</div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                Research
              </div>
              <div className="mt-1">
                <AgentStatusLabel status={getStatus('research')} />
              </div>
            </div>

            <div className="space-y-2">
              <div className={`p-2.5 rounded-lg border ${nodeBorderClass(getStatus('reasoning'))}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    03A Reasoning
                  </span>
                  <AgentStatusLabel status={getStatus('reasoning')} />
                </div>
              </div>
              <div className={`p-2.5 rounded-lg border ${nodeBorderClass(getStatus('risk'))}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    03B Risk
                  </span>
                  <AgentStatusLabel status={getStatus('risk')} />
                </div>
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${nodeBorderClass(getStatus('planning'))}`}>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">04</div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                Planning
              </div>
              <div className="mt-1">
                <AgentStatusLabel status={getStatus('planning')} />
              </div>
            </div>

            <div className={`p-3 rounded-lg border ${nodeBorderClass(getStatus('verification'))}`}>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">05</div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                Verification
              </div>
              <div className="mt-1">
                <AgentStatusLabel status={getStatus('verification')} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Detailed Agent Output Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {AGENT_ORDER.map((role) => {
          const meta = AGENT_METADATA[role];
          const run = latestByRole.get(role);
          const status = run?.status ?? 'pending';
          const key = `${role}-${run?.cycle ?? 1}`;
          const isExpanded = expandedRunKey === key;

          return (
            <div
              key={role}
              className="p-4 sm:p-5 rounded-xl nirnay-surface flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{meta.stage}</span>
                  <span className="font-mono tabular-nums">{formatDuration(run?.durationMs)}</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {meta.title}
                  </h4>
                  <AgentStatusLabel status={status} />
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {meta.roleDescription}
                </p>
                <p className="mt-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {run?.error ? run.error : run?.summary ?? 'Waiting to execute.'}
                </p>
              </div>

              {run?.structuredOutput && (
                <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setExpandedRunKey(isExpanded ? null : key)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {isExpanded ? (
                      <>
                        Hide Output Details <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        Inspect Output Details <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                  {isExpanded && (
                    <div className="mt-3">
                      <FormattedAgentOutput output={run.structuredOutput} />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Execution Timeline */}
      <section className="rounded-xl nirnay-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Execution Timeline
          </h3>
        </div>
        {orderedTimeline.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
            No execution steps recorded yet. Click Run Analysis above to start.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Agent</th>
                  <th className="py-2.5 px-4">Cycle</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Summary</th>
                  <th className="py-2.5 px-5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {orderedTimeline.map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {AGENT_METADATA[run.agentRole].title}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      #{run.cycle}
                    </td>
                    <td className="py-3 px-4">
                      <AgentStatusLabel status={run.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                      {run.error ? run.error : run.summary}
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDuration(run.durationMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
