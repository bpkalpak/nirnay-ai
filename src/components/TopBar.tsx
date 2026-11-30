import { Menu, Plus, User, LogIn, LogOut } from 'lucide-react';
import type { NavPageId } from './Sidebar';
import type { UserProfile } from '../types/nirnay';

const PAGE_TITLES: Record<NavPageId, string> = {
  dashboard: 'Executive Dashboard',
  studio: 'Decision Studio',
  workspace: 'Agent Workspace',
  knowledge: 'Knowledge Base',
  reports: 'Decision Reports',
  approvals: 'Approval Center',
  actions: 'Action Center',
  settings: 'Settings',
};

interface TopBarProps {
  activePage: NavPageId;
  onNewDecision: () => void;
  onOpenMobileMenu: () => void;
  userEmail?: string | null;
  profile?: UserProfile | null;
  onOpenAuth: () => void;
  onSignOut: () => void;
}

export function TopBar({
  activePage,
  onNewDecision,
  onOpenMobileMenu,
  userEmail,
  profile,
  onOpenAuth,
  onSignOut,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 flex items-center justify-between gap-4 px-4 sm:px-6 bg-transparent backdrop-blur-[4px] border-b border-white/30 dark:border-white/12">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="md:hidden p-2 -ml-1 rounded-lg liquid-glass-btn text-slate-700 hover:text-slate-950 dark:text-slate-200 dark:hover:text-white cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
            Nirnay AI
          </span>
          <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">/</span>
          <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
            {PAGE_TITLES[activePage]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {userEmail ? (
          <div className="flex items-center gap-2 mr-1">
            <div className="hidden sm:flex flex-col items-end text-right">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                {profile?.fullName || 'Decision Lead'}
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                {userEmail}
              </span>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out"
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-500 dark:hover:text-red-400 liquid-glass-btn cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 liquid-glass-btn cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5 text-amber-500" />
            <span>Sign In</span>
          </button>
        )}

        <button
          type="button"
          onClick={onNewDecision}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Decision
        </button>
      </div>
    </header>
  );
}
