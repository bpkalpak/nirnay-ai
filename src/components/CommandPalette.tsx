import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  Cpu,
  FileBarChart2,
  FolderOpen,
  LayoutDashboard,
  Play,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { DecisionRecord } from '../types/nirnay';
import type { NavPageId } from './Sidebar';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  decisions: DecisionRecord[];
  onNavigate: (page: NavPageId) => void;
  onOpenDecision: (id: string, page: NavPageId) => void;
  onLoadDemo: () => void;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  icon: typeof LayoutDashboard;
  action: () => void;
}

export function CommandPalette({
  open,
  onClose,
  decisions,
  onNavigate,
  onOpenDecision,
  onLoadDemo,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const items = useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = [
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        label: 'Executive Dashboard',
        sublabel: 'Metrics, 7-day activity & recent decisions',
        icon: LayoutDashboard,
        action: () => onNavigate('dashboard'),
      },
      {
        id: 'nav-studio',
        group: 'Navigation',
        label: 'Decision Studio',
        sublabel: 'Define a new business problem & constraints',
        icon: Sparkles,
        action: () => onNavigate('studio'),
      },
      {
        id: 'nav-workspace',
        group: 'Navigation',
        label: 'Agent Workspace',
        sublabel: 'Live 6-agent orchestration & outputs',
        icon: Cpu,
        action: () => onNavigate('workspace'),
      },
      {
        id: 'nav-knowledge',
        group: 'Navigation',
        label: 'Knowledge Base',
        sublabel: 'Upload & inspect PDF, CSV, TXT evidence',
        icon: FolderOpen,
        action: () => onNavigate('knowledge'),
      },
      {
        id: 'nav-reports',
        group: 'Navigation',
        label: 'Decision Reports',
        sublabel: 'Weighted scoring matrix & printable briefs',
        icon: FileBarChart2,
        action: () => onNavigate('reports'),
      },
      {
        id: 'nav-approvals',
        group: 'Navigation',
        label: 'Approval Center',
        sublabel: 'Human-in-the-loop governance gate',
        icon: ShieldCheck,
        action: () => onNavigate('approvals'),
      },
      {
        id: 'nav-actions',
        group: 'Navigation',
        label: 'Action Center',
        sublabel: 'Task board, CSV export & .ics calendar',
        icon: CheckSquare,
        action: () => onNavigate('actions'),
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Settings',
        sublabel: 'Theme, scoring weights & model status',
        icon: Settings,
        action: () => onNavigate('settings'),
      },
    ];

    const actions: CommandItem[] = [
      {
        id: 'act-demo',
        group: 'Quick Actions',
        label: 'Load ₹10 Lakh Indian Manufacturing MSME Demo',
        sublabel: 'Pre-fill rooftop solar vs automation vs process optimization',
        icon: Play,
        action: onLoadDemo,
      },
    ];

    const decisionItems: CommandItem[] = decisions.slice(0, 6).map((d) => ({
      id: `dec-${d.id}`,
      group: 'Recent Decisions',
      label: d.title,
      sublabel: `${d.budgetConstraint} · ${d.status.replace('_', ' ')}`,
      icon: d.report ? FileBarChart2 : Cpu,
      action: () => onOpenDecision(d.id, d.report ? 'reports' : 'workspace'),
    }));

    return [...actions, ...pages, ...decisionItems];
  }, [decisions, onNavigate, onOpenDecision, onLoadDemo]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.sublabel?.toLowerCase().includes(q) ?? false) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick command palette"
    >
      <div
        className="w-full max-w-xl rounded-xl nirnay-surface overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/40 dark:border-white/10">
          <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, decision brief, or scenario..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="p-1.5 rounded-lg liquid-glass-btn text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching commands or decisions.
            </div>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left border border-transparent hover:bg-white/40 hover:border-white/55 dark:hover:bg-white/[0.08] dark:hover:border-white/15 transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 group-hover:text-indigo-500 dark:group-hover:text-indigo-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </div>
                      {item.sublabel && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.group} · {item.sublabel}
                        </div>
                      )}
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-indigo-500 dark:group-hover:text-indigo-300 shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
