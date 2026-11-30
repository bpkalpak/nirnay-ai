import {
  CheckSquare,
  Cpu,
  FileBarChart2,
  FolderOpen,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

export type NavPageId =
  | 'dashboard'
  | 'studio'
  | 'workspace'
  | 'knowledge'
  | 'reports'
  | 'approvals'
  | 'actions'
  | 'settings';

interface NavItem {
  id: NavPageId;
  label: string;
  icon: typeof LayoutDashboard;
  badgeCount?: number;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  pendingApprovals: number;
  openTasks: number;
}

export function Sidebar({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  pendingApprovals,
  openTasks,
}: SidebarProps) {
  const navGroups: NavGroup[] = [
    {
      title: 'Intelligence',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'studio', label: 'Decision Studio', icon: Sparkles },
        { id: 'workspace', label: 'Agent Workspace', icon: Cpu },
        { id: 'knowledge', label: 'Knowledge Base', icon: FolderOpen },
      ],
    },
    {
      title: 'Governance & Execution',
      items: [
        { id: 'reports', label: 'Decision Reports', icon: FileBarChart2 },
        {
          id: 'approvals',
          label: 'Approval Center',
          icon: ShieldCheck,
          badgeCount: pendingApprovals > 0 ? pendingApprovals : undefined,
        },
        {
          id: 'actions',
          label: 'Action Center',
          icon: CheckSquare,
          badgeCount: openTasks > 0 ? openTasks : undefined,
        },
      ],
    },
    {
      title: 'Workspace',
      items: [{ id: 'settings', label: 'Settings', icon: Settings }],
    },
  ];

  const renderNavContent = (isMobile: boolean) => {
    const isCompact = collapsed && !isMobile;
    return (
      <div className="flex flex-col h-full bg-transparent backdrop-blur-[4px] border-r border-white/30 dark:border-white/12 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] select-none">
        <div
          className={`h-14 flex items-center bg-transparent border-b border-white/25 dark:border-white/10 px-3 ${
            isCompact ? 'justify-center' : 'justify-between'
          }`}
        >
          {!isCompact && (
            <button
              type="button"
              onClick={() => {
                onSelectPage('dashboard');
                onCloseMobile();
              }}
              className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md px-1 py-1 cursor-pointer"
            >
              <img
                src="/assets/aistudio/image_748ca1d0.png"
                alt="Nirnay AI logo"
                className="h-7 w-auto object-contain shrink-0 select-none"
              />
              <span className="font-display font-semibold text-base tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Nirnay AI
              </span>
            </button>
          )}

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation"
              className="p-2 rounded-lg liquid-glass-btn text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-2 rounded-lg liquid-glass-btn text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5 bg-transparent" aria-label="Main navigation">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              {!isCompact && (
                <div className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  {group.title}
                </div>
              )}
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectPage(item.id);
                      onCloseMobile();
                    }}
                    title={isCompact ? item.label : undefined}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 cursor-pointer ${
                      isCompact ? 'justify-center px-2' : 'justify-between'
                    } ${
                      isActive
                        ? 'liquid-glass-option-active text-indigo-700 dark:text-white'
                        : 'border border-transparent text-slate-800 hover:text-slate-950 hover:bg-white/20 hover:border-white/45 dark:text-slate-200 dark:hover:text-white dark:hover:bg-white/[0.06] dark:hover:border-white/20'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-indigo-600 dark:text-indigo-300' : ''
                        }`}
                      />
                      {!isCompact && <span className="truncate whitespace-nowrap">{item.label}</span>}
                    </span>
                    {!isCompact && item.badgeCount !== undefined && (
                      <span className="text-xs font-mono tabular-nums text-indigo-600 dark:text-indigo-300">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`relative z-20 hidden md:block shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {renderNavContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{renderNavContent(true)}</div>
        </div>
      )}
    </>
  );
}
