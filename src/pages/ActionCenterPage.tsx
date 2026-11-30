import { useState, type FormEvent } from 'react';
import {
  Calendar,
  CheckSquare,
  Download,
  Edit3,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { ActionTask, AuditLogEntry, DecisionRecord } from '../types/nirnay';
import { api, downloadTextFile, exportTasksToCsv, exportTasksToIcs } from '../services/api';

interface ActionCenterPageProps {
  tasks: ActionTask[];
  decisions: DecisionRecord[];
  auditLogs: AuditLogEntry[];
  onTasksChanged: () => Promise<void>;
  onOpenApprovals: () => void;
}

const COLUMNS: { key: ActionTask['status']; label: string }[] = [
  { key: 'todo', label: 'To Do' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
];

export function ActionCenterPage({
  tasks,
  decisions,
  auditLogs,
  onTasksChanged,
  onOpenApprovals,
}: ActionCenterPageProps) {
  const [activeTab, setActiveTab] = useState<'board' | 'list' | 'audit'>('board');
  const [filterDecisionId, setFilterDecisionId] = useState<string>('all');
  const [editingTask, setEditingTask] = useState<ActionTask | null>(null);
  const [creatingOpen, setCreatingOpen] = useState(false);

  const approvedDecisions = decisions.filter((d) => d.status === 'approved');
  const [newDecisionId, setNewDecisionId] = useState(approvedDecisions[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState('Phase 1');
  const [newAssignee, setNewAssignee] = useState('Operations Lead');
  const [newPriority, setNewPriority] = useState<ActionTask['priority']>('medium');
  const [newDueDate, setNewDueDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [newDescription, setNewDescription] = useState('');

  const visibleTasks =
    filterDecisionId === 'all'
      ? tasks
      : tasks.filter((t) => t.decisionId === filterDecisionId);

  const completedCount = visibleTasks.filter((t) => t.status === 'completed').length;
  const inProgressCount = visibleTasks.filter((t) => t.status === 'in_progress').length;
  const overallProgress =
    visibleTasks.length > 0
      ? Math.round(visibleTasks.reduce((s, t) => s + t.progress, 0) / visibleTasks.length)
      : 0;

  const handleQuickStatus = async (task: ActionTask, status: ActionTask['status']) => {
    await api.updateTask(task.id, {
      status,
      progress: status === 'completed' ? 100 : status === 'todo' ? 0 : Math.max(25, task.progress),
    });
    await onTasksChanged();
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    await api.updateTask(editingTask.id, {
      title: editingTask.title,
      status: editingTask.status,
      priority: editingTask.priority,
      dueDate: editingTask.dueDate,
      progress: editingTask.progress,
      assignee: editingTask.assignee,
      notes: editingTask.notes,
    });
    setEditingTask(null);
    await onTasksChanged();
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDecisionId) return;
    await api.createTask({
      decisionId: newDecisionId,
      title: newTitle.trim(),
      phase: newPhase.trim() || 'Execution',
      description: newDescription.trim(),
      priority: newPriority,
      dueDate: newDueDate,
      assignee: newAssignee.trim() || 'Operations Lead',
    });
    setNewTitle('');
    setNewDescription('');
    setCreatingOpen(false);
    await onTasksChanged();
  };

  const priorityTone: Record<ActionTask['priority'], string> = {
    critical: 'text-rose-600 dark:text-rose-400',
    high: 'text-amber-600 dark:text-amber-400',
    medium: 'text-blue-600 dark:text-blue-400',
    low: 'text-slate-500 dark:text-slate-400',
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="p-5 rounded-xl nirnay-surface flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Execution & Task Action Center
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Internal task tracking generated from approved decision plans. External vendor or hardware steps remain manual real-world actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center p-1 rounded-lg liquid-glass-control">
            <button
              type="button"
              onClick={() => setActiveTab('board')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'board'
                  ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                  : 'border border-transparent text-slate-600 dark:text-slate-300'
              }`}
            >
              Board
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'list'
                  ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                  : 'border border-transparent text-slate-600 dark:text-slate-300'
              }`}
            >
              List
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                activeTab === 'audit'
                  ? 'liquid-glass-option-active text-slate-900 dark:text-white'
                  : 'border border-transparent text-slate-600 dark:text-slate-300'
              }`}
            >
              Audit ({auditLogs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                'nirnay-tasks.csv',
                exportTasksToCsv(visibleTasks),
                'text/csv;charset=utf-8'
              )
            }
            disabled={visibleTasks.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                'nirnay-milestones.ics',
                exportTasksToIcs(visibleTasks),
                'text/calendar;charset=utf-8'
              )
            }
            disabled={visibleTasks.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn disabled:opacity-50 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            .ICS
          </button>

          {approvedDecisions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setNewDecisionId(approvedDecisions[0].id);
                setCreatingOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
          )}
        </div>
      </div>

      {activeTab === 'audit' ? (
        <section className="rounded-xl nirnay-surface overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Timestamp</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {log.actor}
                    </td>
                    <td className="py-2.5 px-5 text-slate-600 dark:text-slate-300">
                      {log.details}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : tasks.length === 0 ? (
        <div className="p-12 rounded-xl nirnay-surface text-center">
          <CheckSquare className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No Approved Action Tasks Yet
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Approve a completed decision in the Approval Center to automatically convert its implementation roadmap into trackable tasks.
          </p>
          <button
            type="button"
            onClick={onOpenApprovals}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Go to Approval Center
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Execution Summary Strip + Filter */}
          <div className="p-4 rounded-xl nirnay-surface flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <select
              aria-label="Filter tasks by approved decision"
              value={filterDecisionId}
              onChange={(e) => setFilterDecisionId(e.target.value)}
              className="px-3 py-1.5 rounded-lg text-xs liquid-glass-control text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <option value="all">All Approved Decisions ({tasks.length} tasks)</option>
              {approvedDecisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>{completedCount} completed</span>
              <span>{inProgressCount} in progress</span>
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold">
                {overallProgress}% avg progress
              </span>
            </div>
          </div>

          {activeTab === 'board' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              {COLUMNS.map((col) => {
                const colTasks = visibleTasks.filter((t) => t.status === col.key);
                return (
                  <div key={col.key} className="p-4 rounded-xl nirnay-surface space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800/80">
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {col.label}
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {colTasks.length}
                      </span>
                    </div>

                    {colTasks.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        No tasks in {col.label}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {colTasks.map((task) => (
                          <div
                            key={task.id}
                            className="p-3.5 rounded-lg liquid-glass-control space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {task.phase} ·{' '}
                                <span className={`font-medium capitalize ${priorityTone[task.priority]}`}>
                                  {task.priority}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setEditingTask(task)}
                                aria-label={`Edit ${task.title}`}
                                className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {task.title}
                            </div>

                            {task.description && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2">
                                {task.description}
                              </p>
                            )}

                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                <span>Progress</span>
                                <span>{task.progress}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className="h-full bg-indigo-600 transition-all"
                                  style={{ width: `${task.progress}%` }}
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                              <span className="truncate">{task.assignee}</span>
                              <span className="font-mono tabular-nums shrink-0">
                                Due {task.dueDate}
                              </span>
                            </div>

                            {task.dependencies.length > 0 && (
                              <div className="text-[11px] text-slate-400 truncate">
                                Deps: {task.dependencies.join(', ')}
                              </div>
                            )}

                            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-2">
                              <span className="text-[10px] text-slate-400">
                                Internal Task Tracking
                              </span>
                              <select
                                aria-label={`Change status for ${task.title}`}
                                value={task.status}
                                onChange={(e) =>
                                  void handleQuickStatus(
                                    task,
                                    e.target.value as ActionTask['status']
                                  )
                                }
                                className="px-2 py-1 rounded-md text-[11px] liquid-glass-control text-slate-800 dark:text-slate-200 cursor-pointer"
                              >
                                <option value="todo">To Do</option>
                                <option value="in_progress">In Progress</option>
                                <option value="completed">Completed</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            /* High-Density Executive Table View */
            <div className="rounded-xl nirnay-surface overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-5">Task</th>
                      <th className="py-3 px-3">Phase</th>
                      <th className="py-3 px-3">Owner</th>
                      <th className="py-3 px-3">Priority</th>
                      <th className="py-3 px-3 text-right">Due Date</th>
                      <th className="py-3 px-3 text-right">Progress</th>
                      <th className="py-3 px-5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {visibleTasks.map((task) => (
                      <tr key={task.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <td className="py-3 px-5">
                          <button
                            type="button"
                            onClick={() => setEditingTask(task)}
                            className="text-left font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-500 cursor-pointer"
                          >
                            {task.title}
                          </button>
                        </td>
                        <td className="py-3 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {task.phase}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {task.assignee}
                        </td>
                        <td className={`py-3 px-3 capitalize font-medium whitespace-nowrap ${priorityTone[task.priority]}`}>
                          {task.priority}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {task.dueDate}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {task.progress}%
                        </td>
                        <td className="py-3 px-5 text-right">
                          <select
                            aria-label={`Change status for ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              void handleQuickStatus(
                                task,
                                e.target.value as ActionTask['status']
                              )
                            }
                            className="px-2 py-1 rounded-md text-[11px] liquid-glass-control text-slate-800 dark:text-slate-200 cursor-pointer"
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg p-6 rounded-xl nirnay-surface space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Edit Action Task
              </h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Task Title
              </label>
              <input
                type="text"
                value={editingTask.title}
                onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                className="w-full px-3 py-2 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={editingTask.status}
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      status: e.target.value as ActionTask['status'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                >
                  <option value="todo">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Priority
                </label>
                <select
                  value={editingTask.priority}
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      priority: e.target.value as ActionTask['priority'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={editingTask.dueDate}
                  onChange={(e) => setEditingTask({ ...editingTask, dueDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Owner / Assignee
                </label>
                <input
                  type="text"
                  value={editingTask.assignee}
                  onChange={(e) => setEditingTask({ ...editingTask, assignee: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Progress ({editingTask.progress}%)
              </label>
              <input
                type="range"
                min={0}
                max={100}
                value={editingTask.progress}
                onChange={(e) =>
                  setEditingTask({ ...editingTask, progress: Number(e.target.value) })
                }
                className="w-full accent-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Execution Notes
              </label>
              <textarea
                rows={2}
                value={editingTask.notes}
                onChange={(e) => setEditingTask({ ...editingTask, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Task Modal */}
      {creatingOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <form
            onSubmit={handleCreateTask}
            className="w-full max-w-lg p-6 rounded-xl nirnay-surface space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Add Follow-Up Task
              </h3>
              <button
                type="button"
                onClick={() => setCreatingOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Approved Decision
              </label>
              <select
                value={newDecisionId}
                onChange={(e) => setNewDecisionId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
              >
                {approvedDecisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Task Title
              </label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Request 3 vendor quotes for VFD retrofit"
                className="w-full px-3 py-2 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Phase
                </label>
                <input
                  type="text"
                  value={newPhase}
                  onChange={(e) => setNewPhase(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Priority
                </label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as ActionTask['priority'])}
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Owner
              </label>
              <input
                type="text"
                value={newAssignee}
                onChange={(e) => setNewAssignee(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-xs liquid-glass-control text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreatingOpen(false)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary cursor-pointer"
              >
                Create Task
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
