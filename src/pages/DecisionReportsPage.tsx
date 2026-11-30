import { useState } from 'react';
import { Download, FileBarChart2, Printer, ShieldCheck } from 'lucide-react';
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
import type { DecisionRecord, DecisionReport } from '../types/nirnay';
import { DecisionStatusLabel } from '../components/StatusText';
import { downloadTextFile } from '../services/api';

interface DecisionReportsPageProps {
  decisions: DecisionRecord[];
  selectedDecisionId: string | null;
  onSelectDecision: (id: string) => void;
  onOpenApprovalCenter: (decisionId: string) => void;
  onOpenWorkspace: (decisionId: string) => void;
}

export function reportToMarkdown(decision: DecisionRecord, report: DecisionReport): string {
  const lines: string[] = [
    `# Nirnay AI — Decision Report`,
    `Title: ${decision.title}`,
    `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
    `Status: ${decision.status}`,
    ``,
    `## 1. Executive Summary`,
    report.executiveSummary,
    ``,
    `## 2. Problem Definition`,
    report.problemDefinition,
    ``,
    `## 3. Available Evidence`,
    ...report.availableEvidence.map(
      (e) => `- [${e.type}] ${e.claim} (Source: ${e.source} — ${e.citation})`
    ),
    ``,
    `## 4. Assumptions`,
    ...report.assumptions.map((a) => `- ${a}`),
    ``,
    `## 5. Deterministic Decision Comparison Matrix`,
    `Methodology: ${report.scoringMethodologyNote}`,
    ``,
    `Criteria Weights: ${report.criteriaWeights.map((w) => `${w.label} (${w.weight}%)`).join(', ')}`,
    ``,
    ...report.alternatives.map(
      (alt) =>
        `### #${alt.rank} ${alt.name} — Weighted Score: ${alt.weightedTotal}/100\nCost: ${alt.estimatedCost} | Timeline: ${alt.estimatedTimeline}\n${alt.description}`
    ),
    ``,
    `## 6. Risk Assessment`,
    ...report.risks.map(
      (r) =>
        `- [${r.severityLevel.toUpperCase()} · ${r.severityScore}/25] (${r.category}) ${r.title}: ${r.description} | Mitigation: ${r.mitigation}`
    ),
    ``,
    `## 7. Recommended Solution`,
    `**${report.recommendedOptionName}**`,
    report.recommendationRationale,
    ``,
    `## 8. Implementation Roadmap`,
    ...report.roadmapMilestones.map(
      (m) => `- **${m.phase}** (${m.duration}): ${m.objective} | Deliverables: ${m.deliverables.join('; ')}`
    ),
    ``,
    `## 9. Success Metrics`,
    ...report.successMetrics.map(
      (s) => `- ${s.metric}: Target ${s.target} (${s.timeframe}) via ${s.measurementMethod}`
    ),
    ``,
    `## 10. Verification Findings`,
    `Verdict: ${report.verificationFindings.verdict} (Revision Applied: ${report.verificationFindings.revisionApplied ? 'Yes' : 'No'})`,
    report.verificationFindings.summary,
    ``,
    `## 11. Missing Information & Uncertainty`,
    ...report.missingInformation.map((m) => `- ${m}`),
  ];
  return lines.join('\n');
}

export function DecisionReportsPage({
  decisions,
  selectedDecisionId,
  onSelectDecision,
  onOpenApprovalCenter,
  onOpenWorkspace,
}: DecisionReportsPageProps) {
  const completedDecisions = decisions.filter((d) => Boolean(d.report));
  const activeDecision =
    completedDecisions.find((d) => d.id === selectedDecisionId) ?? completedDecisions[0] ?? null;

  const [inspectedOptionId, setInspectedOptionId] = useState<string | null>(null);

  if (!activeDecision || !activeDecision.report) {
    return (
      <div className="p-12 rounded-xl nirnay-surface text-center">
        <FileBarChart2 className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          No Decision Reports Generated Yet
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Once a multi-agent pipeline completes in Agent Workspace, the structured Decision Report and deterministic scoring matrix will appear here.
        </p>
        {decisions[0] && (
          <button
            type="button"
            onClick={() => onOpenWorkspace(decisions[0].id)}
            className="mt-4 px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
          >
            Inspect Agent Workspace
          </button>
        )}
      </div>
    );
  }

  const report = activeDecision.report;
  const inspectedOption =
    report.alternatives.find((a) => a.id === inspectedOptionId) ?? report.alternatives[0];

  const chartData = report.alternatives.map((alt) => ({
    name: alt.name.length > 30 ? `${alt.name.slice(0, 28)}…` : alt.name,
    score: alt.weightedTotal,
    isWinner: alt.id === report.recommendedOptionId,
  }));

  return (
    <div className="space-y-6">
      {/* Report Toolbar */}
      <div className="no-print p-4 sm:p-5 rounded-xl nirnay-surface flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select decision report"
            value={activeDecision.id}
            onChange={(e) => {
              onSelectDecision(e.target.value);
              setInspectedOptionId(null);
            }}
            className="max-w-md px-3 py-1.5 rounded-lg text-sm font-medium liquid-glass-control text-slate-900 dark:text-slate-100 cursor-pointer"
          >
            {completedDecisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <DecisionStatusLabel status={activeDecision.status} />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `nirnay-report-${activeDecision.id.slice(0, 8)}.md`,
                reportToMarkdown(activeDecision, report),
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Markdown
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `nirnay-report-${activeDecision.id.slice(0, 8)}.json`,
                JSON.stringify(report, null, 2),
                'application/json'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={() => onOpenApprovalCenter(activeDecision.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Review in Approval Center
          </button>
        </div>
      </div>

      {/* Report Document Body */}
      <article className="print-report space-y-6">
        {/* Executive Summary & Recommendation */}
        <section className="p-6 rounded-xl nirnay-surface space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Generated {new Date(report.generatedAt).toLocaleString()}
              {activeDecision.isIllustrativeSample ? ' · Illustrative Sample Scenario' : ''}
            </span>
            <span className="font-mono tabular-nums">
              Verification: {report.verificationFindings.verdict}
            </span>
          </div>

          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            {activeDecision.title}
          </h2>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2">
            <div className="lg:col-span-2 space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Executive Summary
              </h3>
              <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {report.executiveSummary}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
                  Top Ranked Option (#1)
                </div>
                <div className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {report.recommendedOptionName}
                </div>
              </div>
              <div className="mt-3 pt-2.5 border-t border-indigo-200/70 dark:border-indigo-500/20 flex items-center justify-between text-xs font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                <span>Deterministic Score</span>
                <span className="text-sm font-semibold">
                  {report.alternatives.find((a) => a.id === report.recommendedOptionId)
                    ?.weightedTotal ?? 0}
                  /100
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
              Problem Definition & Constraints
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {report.problemDefinition}
            </p>
            <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Budget: {activeDecision.budgetConstraint} · Timeline: {activeDecision.timelineConstraint} · Resources: {activeDecision.availableResources}
            </div>
          </div>
        </section>

        {/* Deterministic Decision Comparison Matrix + Visual Bar Comparison */}
        <section className="p-6 rounded-xl nirnay-surface space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Deterministic Decision Comparison Matrix
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {report.scoringMethodologyNote}
            </p>
          </div>

          <div className="h-44 w-full no-print">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148,163,184,0.14)"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={180}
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
                <Bar dataKey="score" name="Weighted Score (/100)" radius={[0, 4, 4, 0]}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.isWinner ? '#4F46E5' : '#3B82F6'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Rank & Option</th>
                  <th className="py-2.5 px-3">Est. Cost / Timeline</th>
                  {report.criteriaWeights.map((c) => (
                    <th key={c.key} className="py-2.5 px-3 text-right whitespace-nowrap">
                      {c.label} ({c.weight}%)
                    </th>
                  ))}
                  <th className="py-2.5 pl-3 text-right whitespace-nowrap">Weighted Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.alternatives.map((alt) => (
                  <tr
                    key={alt.id}
                    onClick={() => setInspectedOptionId(alt.id)}
                    className={`cursor-pointer transition-colors ${
                      alt.id === inspectedOption?.id
                        ? 'bg-indigo-50/50 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        #{alt.rank} · {alt.name}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5 max-w-xs">
                        {alt.description}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <div>{alt.estimatedCost}</div>
                      <div className="text-slate-400 mt-0.5">{alt.estimatedTimeline}</div>
                    </td>
                    {report.criteriaWeights.map((c) => (
                      <td
                        key={c.key}
                        className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200"
                      >
                        {alt.scores[c.key]}/10
                      </td>
                    ))}
                    <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">
                      {alt.weightedTotal}/100
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Interactive Score Justification Inspector */}
          {inspectedOption && (
            <div className="p-4 rounded-xl liquid-glass-control space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Criterion Breakdown · #{inspectedOption.rank} {inspectedOption.name}
                </div>
                <div className="text-xs font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                  {inspectedOption.weightedTotal}/100
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                {report.criteriaWeights.map((c) => (
                  <div key={c.key} className="space-y-1">
                    <div className="flex items-center justify-between font-medium text-slate-700 dark:text-slate-200">
                      <span className="truncate">{c.label}</span>
                      <span className="font-mono tabular-nums">{inspectedOption.scores[c.key]}/10</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {inspectedOption.justifications[c.key]}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Alternative Pros & Cons */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            {report.alternatives.map((alt) => (
              <div
                key={alt.id}
                className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
              >
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  #{alt.rank} {alt.name}
                </div>
                <div>
                  <div className="text-emerald-600 dark:text-emerald-400 font-medium">Strengths</div>
                  <ul className="mt-1 space-y-1 text-slate-600 dark:text-slate-300 list-disc list-inside">
                    {alt.pros.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="text-amber-600 dark:text-amber-400 font-medium">Trade-offs</div>
                  <ul className="mt-1 space-y-1 text-slate-600 dark:text-slate-300 list-disc list-inside">
                    {alt.cons.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Evidence & Assumptions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="p-6 rounded-xl nirnay-surface space-y-3">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Available Evidence & Source Citations
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {report.availableEvidence.map((ev, idx) => (
                <div key={idx} className="py-2.5">
                  <div className="text-slate-800 dark:text-slate-200">{ev.claim}</div>
                  <div className="text-slate-500 dark:text-slate-400 mt-1">
                    Source: {ev.source} · {ev.citation} ({ev.type})
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="p-6 rounded-xl nirnay-surface space-y-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Explicit Assumptions
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc list-inside">
                {report.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Missing Information & Uncertainty
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-amber-700 dark:text-amber-300 list-disc list-inside">
                {report.missingInformation.map((m, idx) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>

        {/* Risk Assessment */}
        <section className="p-6 rounded-xl nirnay-surface space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Risk Assessment Matrix
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Risk</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">L × I</th>
                  <th className="py-2.5 px-3">Severity</th>
                  <th className="py-2.5 pl-3">Mitigation Plan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {report.risks.map((risk) => (
                  <tr key={risk.id}>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {risk.title}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {risk.description}
                      </div>
                    </td>
                    <td className="py-3 px-3 capitalize text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {risk.category}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                      {risk.likelihood} × {risk.impact} = {risk.severityScore}
                    </td>
                    <td className="py-3 px-3 capitalize whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                      {risk.severityLevel}
                    </td>
                    <td className="py-3 pl-3 text-slate-600 dark:text-slate-300">
                      {risk.mitigation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Recommendation Rationale, Roadmap, Success Metrics, Verification */}
        <section className="p-6 rounded-xl nirnay-surface space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Recommendation Rationale
            </h3>
            <p className="mt-2 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {report.recommendationRationale}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Implementation Roadmap ({report.roadmapMilestones.length} Phases)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {report.roadmapMilestones.map((m, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{m.phase}</span>
                    <span className="font-mono tabular-nums">{m.duration}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{m.objective}</p>
                  <ul className="space-y-1 text-slate-500 dark:text-slate-400 list-disc list-inside">
                    {m.deliverables.map((d, di) => (
                      <li key={di}>{d}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800/80">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Success Metrics
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {report.successMetrics.map((sm, idx) => (
                  <div key={idx} className="py-2">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {sm.metric} — Target: {sm.target}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {sm.measurementMethod} · Timeframe: {sm.timeframe}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Verification Agent Audit
              </h3>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Verdict: {report.verificationFindings.verdict} · Auto-Revision Applied:{' '}
                  {report.verificationFindings.revisionApplied ? 'Yes' : 'No'}
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  {report.verificationFindings.summary}
                </p>
                {report.verificationFindings.contradictions.length > 0 && (
                  <div>
                    <div className="font-medium text-amber-600 dark:text-amber-400">
                      Flagged Contradictions
                    </div>
                    <ul className="list-disc list-inside text-slate-500 dark:text-slate-400">
                      {report.verificationFindings.contradictions.map((c, ci) => (
                        <li key={ci}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </article>
    </div>
  );
}
