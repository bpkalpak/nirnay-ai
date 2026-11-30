import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileBarChart2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { DecisionRecord, UserProfile } from '../types/nirnay';
import { DecisionStatusLabel } from '../components/StatusText';
import { api } from '../services/api';

interface ApprovalCenterPageProps {
  decisions: DecisionRecord[];
  profile: UserProfile | null;
  selectedDecisionId: string | null;
  onSelectDecision: (id: string) => void;
  onApprovedAndRefresh: (decisionId: string) => Promise<void>;
  onOpenReport: (decisionId: string) => void;
  onOpenActionCenter: () => void;
}

export function ApprovalCenterPage({
  decisions,
  profile,
  selectedDecisionId,
  onSelectDecision,
  onApprovedAndRefresh,
  onOpenReport,
  onOpenActionCenter,
}: ApprovalCenterPageProps) {
  const reviewable = decisions.filter((d) => Boolean(d.report));
  const activeDecision =
    reviewable.find((d) => d.id === selectedDecisionId) ??
    reviewable.find((d) => d.status === 'pending_approval') ??
    reviewable[0] ??
    null;

  const [comment, setComment] = useState('');
  const [reviewerName, setReviewerName] = useState(profile?.fullName ?? 'Decision Approver');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAction = async (action: 'approved' | 'rejected' | 'revision_requested') => {
    if (!activeDecision) return;
    setError(null);
    setFeedback(null);

    if (!comment.trim()) {
      setError('Please enter a review comment before recording an approval decision.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.approveDecision(activeDecision.id, {
        action,
        comment: comment.trim(),
        reviewerName: reviewerName.trim() || profile?.fullName || 'Decision Approver',
        reviewerRole: profile?.role || 'Approver',
      });
      setComment('');
      if (action === 'approved') {
        setFeedback(
          `Decision approved. Generated ${result.generatedTasksCount} implementation tasks in Action Center.`
        );
      } else {
        setFeedback(`Decision status updated to ${action.replace('_', ' ')}.`);
      }
      await onApprovedAndRefresh(activeDecision.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit approval action.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!activeDecision || !activeDecision.report) {
    return (
      <div className="p-12 rounded-xl nirnay-surface text-center">
        <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          No Decisions Ready for Human Approval
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
          Completed multi-agent analyses appear here for explicit human review before any tasks are generated.
        </p>
      </div>
    );
  }

  const report = activeDecision.report;
  const topOption = report.alternatives[0];
  const runnerUp = report.alternatives[1];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Queue */}
      <aside className="lg:col-span-4 rounded-xl nirnay-surface overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800/80">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Approval Queue ({reviewable.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Human sign-off required prior to execution
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[600px] overflow-y-auto">
          {reviewable.map((d) => {
            const isSelected = d.id === activeDecision.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  onSelectDecision(d.id);
                  setFeedback(null);
                  setError(null);
                }}
                className={`w-full text-left p-4 transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white/20 dark:bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                    : 'hover:bg-white/12 dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                  {d.title}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <DecisionStatusLabel status={d.status} />
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {new Date(d.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Review Panel */}
      <div className="lg:col-span-8 space-y-6">
        <section className="p-6 rounded-xl nirnay-surface space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <DecisionStatusLabel status={activeDecision.status} />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Verification: {report.verificationFindings.verdict}
                </span>
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100 mt-2">
                {activeDecision.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenReport(activeDecision.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              Full Report
            </button>
          </div>

          {/* Executive Brief & Score Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {topOption && (
              <div className="p-3.5 rounded-lg liquid-glass-option-active ring-1 ring-indigo-400/40">
                <div className="text-indigo-700 dark:text-indigo-300 font-medium">
                  #1 Recommended Option
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {topOption.name}
                </div>
                <div className="mt-1.5 font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                  Score: {topOption.weightedTotal}/100 · {topOption.estimatedCost}
                </div>
              </div>
            )}
            {runnerUp && (
              <div className="p-3.5 rounded-lg liquid-glass-control">
                <div className="text-slate-600 dark:text-slate-400 font-medium">
                  #2 Alternative
                </div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 mt-1">
                  {runnerUp.name}
                </div>
                <div className="mt-1.5 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Score: {runnerUp.weightedTotal}/100 · {runnerUp.estimatedCost}
                </div>
              </div>
            )}
          </div>

          <div className="p-4 rounded-lg liquid-glass-control space-y-2 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {report.executiveSummary}
            </p>
            <div className="pt-2 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {report.proposedTasks.length} proposed tasks · {report.roadmapMilestones.length} phases · {report.risks.length} identified risks
            </div>
          </div>

          <div className="p-3.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
            Governance Guardrail: No internal implementation tasks or external actions are created until a human reviewer explicitly clicks Approve & Generate Tasks below.
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-rose-500/40 bg-rose-500/10 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {feedback && (
            <div className="p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-300">
              <span>{feedback}</span>
              {activeDecision.status === 'approved' && (
                <button
                  type="button"
                  onClick={onOpenActionCenter}
                  className="font-semibold underline cursor-pointer"
                >
                  Open Action Center →
                </button>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label
                htmlFor="reviewer-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Reviewer Name
              </label>
              <input
                id="reviewer-name"
                type="text"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                className="w-full sm:w-72 px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>

            <div>
              <label
                htmlFor="approval-comment"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Decision Review Comment (Required for Audit Trail)
              </label>
              <textarea
                id="approval-comment"
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Record budget sign-off notes, conditions, or revision requirements..."
                className="w-full px-3.5 py-2.5 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAction('approved')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-emerald disabled:opacity-60 cursor-pointer"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Approve & Generate Tasks
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAction('revision_requested')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium liquid-glass-btn-amber text-amber-800 dark:text-amber-200 disabled:opacity-60 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Request Revision
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAction('rejected')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium liquid-glass-btn-rose text-rose-800 dark:text-rose-200 disabled:opacity-60 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Reject Decision
              </button>
            </div>
          </div>
        </section>

        {/* Approval History */}
        <section className="p-6 rounded-xl nirnay-surface">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Approval & Audit History
          </h3>
          {activeDecision.approvals.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No human review actions recorded for this decision yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {activeDecision.approvals.map((app) => (
                <div key={app.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 capitalize">
                      {app.action.replace('_', ' ')} · by {app.reviewerName} ({app.reviewerRole})
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-1">{app.comment}</p>
                  </div>
                  <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap">
                    {new Date(app.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
