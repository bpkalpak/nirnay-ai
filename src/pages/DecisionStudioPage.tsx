import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Check, Loader2, Play, Sparkles } from 'lucide-react';
import type { CriteriaWeight, DecisionCategory, KnowledgeDocument } from '../types/nirnay';
import { CATEGORY_LABELS, PRESET_SCENARIOS, type PresetScenario } from '../data/sampleScenarios';

interface DecisionStudioPageProps {
  documents: KnowledgeDocument[];
  criteriaWeights: CriteriaWeight[];
  preselectedDocIds: string[];
  initialScenarioId?: string | null;
  onConsumeInitialScenario: () => void;
  onCreateAndRun: (payload: {
    title: string;
    category: DecisionCategory;
    problemStatement: string;
    objectives: string;
    budgetConstraint: string;
    timelineConstraint: string;
    availableResources: string;
    documentIds: string[];
    isIllustrativeSample?: boolean;
  }) => Promise<void>;
  onOpenKnowledgeBase: () => void;
}

export function DecisionStudioPage({
  documents,
  criteriaWeights,
  preselectedDocIds,
  initialScenarioId,
  onConsumeInitialScenario,
  onCreateAndRun,
  onOpenKnowledgeBase,
}: DecisionStudioPageProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DecisionCategory>('manufacturing');
  const [problemStatement, setProblemStatement] = useState('');
  const [objectives, setObjectives] = useState('');
  const [budgetConstraint, setBudgetConstraint] = useState('');
  const [timelineConstraint, setTimelineConstraint] = useState('');
  const [availableResources, setAvailableResources] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>(preselectedDocIds);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isIllustrativeSample, setIsIllustrativeSample] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyScenario = (scenario: PresetScenario) => {
    setActivePresetId(scenario.id);
    setTitle(scenario.title);
    setCategory(scenario.category);
    setProblemStatement(scenario.problemStatement);
    setObjectives(scenario.objectives);
    setBudgetConstraint(scenario.budgetConstraint);
    setTimelineConstraint(scenario.timelineConstraint);
    setAvailableResources(scenario.availableResources);
    setIsIllustrativeSample(scenario.isIllustrativeSample);
    const sampleFiles: Record<string, string> = {
      'doc-illustrative-energy-csv': 'Illustrative_MSME_Energy_Cost_Ledger_FY26.csv',
      'doc-illustrative-ops-brief': 'Illustrative_Plant_Operations_Brief.txt',
    };
    setSelectedDocIds(scenario.recommendedDocIds.flatMap(id => {
      const doc = documents.find(d => d.id === id || (d.isIllustrativeSample && d.name === sampleFiles[id]));
      return doc ? [doc.id] : [];
    }));
    setError(null);
  };

  useEffect(() => {
    if (initialScenarioId) {
      const found = PRESET_SCENARIOS.find((s) => s.id === initialScenarioId);
      if (found) {
        applyScenario(found);
      }
      onConsumeInitialScenario();
    }
  }, [initialScenarioId]);

  useEffect(() => {
    if (preselectedDocIds.length > 0) {
      setSelectedDocIds((prev) => Array.from(new Set([...prev, ...preselectedDocIds])));
    }
  }, [preselectedDocIds]);

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim() || !problemStatement.trim() || !objectives.trim()) {
      setError('Please provide a decision title, problem statement, and primary objectives.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateAndRun({
        title: title.trim(),
        category,
        problemStatement: problemStatement.trim(),
        objectives: objectives.trim(),
        budgetConstraint: budgetConstraint.trim() || 'Not specified',
        timelineConstraint: timelineConstraint.trim() || 'Not specified',
        availableResources: availableResources.trim() || 'Standard internal resources',
        documentIds: selectedDocIds,
        isIllustrativeSample,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start multi-agent analysis.');
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Preset Scenarios Strip */}
      <section className="p-5 sm:p-6 rounded-xl nirnay-surface">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Scenario Templates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select a scenario to pre-fill operational constraints and attach illustrative evidence
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Template figures are illustrative
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {PRESET_SCENARIOS.map((scenario) => {
            const isSelected = activePresetId === scenario.id;
            return (
              <button
                key={scenario.id}
                type="button"
                onClick={() => applyScenario(scenario)}
                className={`text-left p-4 rounded-xl transition-all cursor-pointer ${
                  isSelected
                    ? 'liquid-glass-option-active ring-1 ring-indigo-400/60'
                    : 'liquid-glass-btn'
                }`}
              >
                <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                  {scenario.tag}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 line-clamp-1">
                  {scenario.label}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 font-mono tabular-nums truncate">
                  {scenario.budgetConstraint}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Decision Intake Form */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        <div className="lg:col-span-8 p-5 sm:p-6 rounded-xl nirnay-surface space-y-6">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800/80">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              01. Problem & Strategic Objectives
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Define the core dilemma and competing options for the Orchestrator and Reasoning agents.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="decision-title"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Decision Title
              </label>
              <input
                id="decision-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setIsIllustrativeSample(false);
                  setActivePresetId(null);
                }}
                placeholder="e.g., Operational Cost Reduction Strategy for Machining Plant"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                required
              />
            </div>

            <div>
              <label
                htmlFor="decision-category"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Category
              </label>
              <select
                id="decision-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as DecisionCategory)}
                className="w-full px-3 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer"
              >
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="problem-statement"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Problem Statement & Competing Alternatives
            </label>
            <textarea
              id="problem-statement"
              rows={5}
              value={problemStatement}
              onChange={(e) => setProblemStatement(e.target.value)}
              placeholder="Describe the operational challenge, competing options, and critical bottlenecks..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 leading-relaxed"
              required
            />
          </div>

          <div>
            <label
              htmlFor="decision-objectives"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Primary Objectives & Target Outcomes
            </label>
            <textarea
              id="decision-objectives"
              rows={2}
              value={objectives}
              onChange={(e) => setObjectives(e.target.value)}
              placeholder="e.g., Reduce monthly operating cost by 20% within 9 months without halting production..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              required
            />
          </div>

          <div className="pt-4 border-t border-white/30 dark:border-white/10 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              02. Operational Constraints & Capacity
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="budget-constraint"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Budget Constraint
                </label>
                <input
                  id="budget-constraint"
                  type="text"
                  value={budgetConstraint}
                  onChange={(e) => setBudgetConstraint(e.target.value)}
                  placeholder="e.g., ₹10,00,000 hard capex ceiling"
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>

              <div>
                <label
                  htmlFor="timeline-constraint"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Timeline Constraint
                </label>
                <input
                  id="timeline-constraint"
                  type="text"
                  value={timelineConstraint}
                  onChange={(e) => setTimelineConstraint(e.target.value)}
                  placeholder="e.g., 6 to 9 months"
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="available-resources"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Available Resources & Infrastructure
              </label>
              <textarea
                id="available-resources"
                rows={2}
                value={availableResources}
                onChange={(e) => setAvailableResources(e.target.value)}
                placeholder="List team capacity, facility infrastructure, equipment, or vendor readiness..."
                className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Evidence Selection, Criteria Preview & Launch */}
        <div className="lg:col-span-4 space-y-5">
          <div className="p-5 rounded-xl nirnay-surface">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                03. Evidence Grounding
              </h3>
              <button
                type="button"
                onClick={onOpenKnowledgeBase}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Manage Files
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              Attached documents are cited by the Research Agent and isolated as untrusted data.
            </p>

            {documents.length === 0 ? (
              <div className="p-4 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                No documents in Knowledge Base.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`w-full text-left p-3 rounded-lg transition-all flex items-start gap-2.5 cursor-pointer ${
                        checked
                          ? 'liquid-glass-option-active ring-1 ring-indigo-400/50'
                          : 'liquid-glass-btn'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                          checked
                            ? 'liquid-glass-btn-primary text-white'
                            : 'border-slate-400/50 dark:border-white/25'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {doc.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          {doc.fileType.toUpperCase()}
                          {doc.rowCount !== undefined ? ` · ${doc.rowCount} rows` : ''}
                          {doc.pageCount !== undefined ? ` · ${doc.pageCount} pages` : ''}
                          {doc.isIllustrativeSample ? ' · Illustrative' : ''}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {criteriaWeights.length > 0 && (
            <div className="p-5 rounded-xl nirnay-surface space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Deterministic Matrix Weights
              </div>
              <div className="space-y-2">
                {criteriaWeights.map((w) => (
                  <div key={w.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300">{w.label}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {w.weight}%
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-indigo-500/80"
                        style={{ width: `${Math.min(100, w.weight * 2.5)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-5 rounded-xl nirnay-surface space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
              <Sparkles className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  6-Agent Orchestration Pipeline
                </p>
                <p className="text-slate-500 dark:text-slate-400 mt-1">
                  Orchestrator → Research → Reasoning & Risk (parallel) → Planning → Verification.
                </p>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white liquid-glass-btn-primary disabled:opacity-60 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Launching Pipeline...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Start Multi-Agent Analysis
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
