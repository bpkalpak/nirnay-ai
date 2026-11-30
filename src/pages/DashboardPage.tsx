import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileText,
  Layers,
  Play,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardMetrics, DecisionRecord } from '../types/nirnay';
import { CATEGORY_LABELS } from '../data/sampleScenarios';
import { AgentStatusLabel, DecisionStatusLabel, formatDuration } from '../components/StatusText';
import type { NavPageId } from '../components/Sidebar';

interface DashboardPageProps {
  metrics: DashboardMetrics | null;
  loading: boolean;
  onNavigate: (page: NavPageId) => void;
  onOpenDecision: (decisionId: string, page: NavPageId) => void;
  onLoadDemoScenario: () => void;
}

function DecisionLifecycleSteps({ decision }: { decision: DecisionRecord }) {
  const step1Done = true;
  const step2Done = Boolean(decision.report);
  const step2Active = decision.status === 'analyzing';
  const step3Done = decision.status === 'approved';
  const step3Active = decision.status === 'pending_approval';
  const step4Done = decision.status === 'approved';

  const steps = [
    { label: 'Brief', done: step1Done, active: false },
    { label: 'Agents', done: step2Done, active: step2Active },
    { label: 'Approval', done: step3Done, active: step3Active },
    { label: 'Tasks', done: step4Done, active: false },
  ];

  return (
    <div className="flex items-center gap-1.5 text-[11px]">
      {steps.map((s, idx) => (
        <div key={s.label} className="flex items-center gap-1.5">
          <span
            className={
              s.done
                ? 'font-medium text-emerald-600 dark:text-emerald-400'
                : s.active
                ? 'font-medium text-blue-600 dark:text-blue-400'
                : 'text-slate-400 dark:text-slate-600'
            }
          >
            {s.label}
          </span>
          {idx < steps.length - 1 && (
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              /
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function DashboardPage({
  metrics,
  loading,
  onNavigate,
  onOpenDecision,
  onLoadDemoScenario,
}: DashboardPageProps) {
  const [chartView, setChartView] = useState<'activity' | 'status'>('activity');

  if (loading && !metrics) {
    return (
      <div className="space-y-6">
        <div className="h-24 rounded-xl nirnay-surface animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-28 rounded-xl nirnay-surface animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-xl nirnay-surface animate-pulse" />
      </div>
    );
  }

  const data = metrics ?? {
    totalDecisions: 0,
    pendingApprovals: 0,
    completedDecisions: 0,
    activeAgents: 0,
    completedTasks: 0,
    totalTasks: 0,
    activitySeries: [],
    recentDecisions: [],
    latestAgentRuns: [],
  };

  const taskCompletionRate =
    data.totalTasks > 0 ? Math.round((data.completedTasks / data.totalTasks) * 100) : 0;

  const statusBreakdown = [
    { name: 'Approved', count: data.completedDecisions, color: '#10B981' },
    { name: 'Pending Approval', count: data.pendingApprovals, color: '#F59E0B' },
    {
      name: 'In Pipeline / Other',
      count: Math.max(0, data.totalDecisions - data.completedDecisions - data.pendingApprovals),
      color: '#6366F1',
    },
  ];

  const kpis = [
    {
      label: 'Total Decisions',
      value: data.totalDecisions,
      sub: 'Recorded decision briefs',
      icon: Layers,
    },
    {
      label: 'Pending Approvals',
      value: data.pendingApprovals,
      sub: 'Awaiting human sign-off',
      icon: ShieldAlert,
    },
    {
      label: 'Completed Decisions',
      value: data.completedDecisions,
      sub: 'Approved for execution',
      icon: CheckCircle2,
    },
    {
      label: 'Active AI Agents',
      value: data.activeAgents,
      sub: 'Live Gemini workers',
      icon: Cpu,
    },
    {
      label: 'Completed Tasks',
      value: data.completedTasks,
      sub: `${taskCompletionRate}% of ${data.totalTasks} tasks`,
      icon: FileText,
      progress: taskCompletionRate,
    },
  ];

  const handleOpenRecent = (d: DecisionRecord) => {
    if (d.report) {
      onOpenDecision(d.id, 'reports');
    } else {
      onOpenDecision(d.id, 'workspace');
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Command Header */}
      <div className="p-5 sm:p-6 rounded-xl bg-transparent backdrop-blur-[2px] border border-white/30 dark:border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Multi-Agent Decision Intelligence
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            Intelligence that reasons, decisions that act.
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Transform complex business constraints and raw documents into verified reports, deterministic option matrices, and human-approved task plans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onLoadDemoScenario}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-300" />
            Load ₹10 Lakh MSME Demo
          </button>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary whitespace-nowrap cursor-pointer"
          >
            Start New Decision
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="p-4 sm:p-5 rounded-xl bg-transparent backdrop-blur-[2px] border border-white/30 dark:border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex flex-col justify-between transition-colors hover:border-white/50 dark:hover:border-white/30"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate font-medium">{kpi.label}</span>
                <Icon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              </div>
              <div className="mt-3 text-2xl sm:text-3xl font-display font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-2 space-y-1.5">
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                  {kpi.sub}
                </div>
                {kpi.progress !== undefined && (
                  <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all duration-300"
                      style={{ width: `${kpi.progress}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Analytics + Live Agent Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 p-5 sm:p-6 rounded-xl nirnay-surface">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Decision & Execution Analytics
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Computed directly from live workspace records
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg liquid-glass-control self-start">
              <button
                type="button"
                onClick={() => setChartView('activity')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  chartView === 'activity'
                    ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                    : 'border border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                7-Day Activity
              </button>
              <button
                type="button"
                onClick={() => setChartView('status')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  chartView === 'status'
                    ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                    : 'border border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                Outcome Mix
              </button>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {chartView === 'activity' ? (
                <BarChart
                  data={data.activitySeries}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.14)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0B101D',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="decisions"
                    name="Decisions Created"
                    fill="#6366F1"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="tasksCompleted"
                    name="Tasks Completed"
                    fill="#3B82F6"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              ) : (
                <BarChart
                  data={statusBreakdown}
                  layout="vertical"
                  margin={{ top: 8, right: 24, left: 20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.14)"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={115}
                    tick={{ fill: '#94A3B8', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0B101D',
                      borderColor: '#1E293B',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Decisions" radius={[0, 4, 4, 0]}>
                    {statusBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>

        {/* Agent Execution Status */}
        <section className="p-5 sm:p-6 rounded-xl bg-transparent backdrop-blur-[2px] border border-white/30 dark:border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Agent Runs
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open Workspace
            </button>
          </div>

          {data.latestAgentRuns.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
              <Cpu className="w-6 h-6 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No agent runs recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Launch an analysis in Decision Studio to trace Orchestrator, Research, Reasoning, Risk, Planning, and Verification agents.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.latestAgentRuns.map((run) => (
                <div key={run.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 capitalize truncate">
                      {run.agentRole} Agent · Cycle {run.cycle}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {run.summary}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <AgentStatusLabel status={run.status} />
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                      {formatDuration(run.durationMs)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Decision History */}
      <section className="rounded-xl bg-transparent backdrop-blur-[2px] border border-white/30 dark:border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/25 dark:border-white/10 flex items-center justify-between">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Decision History
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any brief to open its Decision Report or live Agent Workspace
            </p>
          </div>
          {data.recentDecisions.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              View All Reports
            </button>
          )}
        </div>

        {data.recentDecisions.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Your decision ledger is ready
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              Create a decision brief or load the ₹10 Lakh Indian Manufacturing MSME demonstration scenario to launch the 6-agent pipeline.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onLoadDemoScenario}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
              >
                Load ₹10 Lakh MSME Demo
              </button>
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
              >
                Open Decision Studio
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Decision Brief</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Lifecycle</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {data.recentDecisions.map((d) => (
                  <tr
                    key={d.id}
                    onClick={() => handleOpenRecent(d)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {d.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                        {d.budgetConstraint}
                        {d.isIllustrativeSample ? ' · Illustrative Sample' : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {CATEGORY_LABELS[d.category]}
                    </td>
                    <td className="py-3.5 px-4">
                      <DecisionLifecycleSteps decision={d} />
                    </td>
                    <td className="py-3.5 px-4">
                      <DecisionStatusLabel status={d.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(d.updatedAt).toLocaleDateString()}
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
