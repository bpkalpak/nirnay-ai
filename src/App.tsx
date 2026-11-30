import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { CommandPalette } from './components/CommandPalette';
import { Sidebar, type NavPageId } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { AuthModal } from './components/AuthModal';
import { DashboardPage } from './pages/DashboardPage';
import { DecisionStudioPage } from './pages/DecisionStudioPage';
import { AgentWorkspacePage } from './pages/AgentWorkspacePage';
import { KnowledgeBasePage } from './pages/KnowledgeBasePage';
import { DecisionReportsPage } from './pages/DecisionReportsPage';
import { ApprovalCenterPage } from './pages/ApprovalCenterPage';
import { ActionCenterPage } from './pages/ActionCenterPage';
import { SettingsPage } from './pages/SettingsPage';
import { api, setApiAuthToken } from './services/api';
import { supabase } from './services/supabaseClient';
import type {
  ActionTask,
  AuditLogEntry,
  DashboardMetrics,
  DecisionCategory,
  DecisionRecord,
  KnowledgeDocument,
  SystemHealth,
  UserProfile,
} from './types/nirnay';

export default function App() {
  const [recovering, setRecovering] = useState(false);
  const [identity, setIdentity] = useState<{ id: string; email: string | null } | null>(
    supabase ? null : { id: 'local', email: null }
  );
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (!session) setRecovering(false);
      setApiAuthToken(session?.access_token ?? null);
      setIdentity({ id: session?.user.id ?? 'guest', email: session?.user.email ?? null });
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (!identity) return null;
  if (recovering) return <AuthModal key="recovery" isOpen initialMode="recovery"
    onClose={() => setRecovering(false)} onSuccess={() => setRecovering(false)} />;
  return <Workspace key={identity.id} currentUserEmail={identity.email} signedOut={identity.id === 'guest'} />;
}

function Workspace({ currentUserEmail, signedOut }: { currentUserEmail: string | null; signedOut: boolean }) {
  const [activePage, setActivePage] = useState<NavPageId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(signedOut);
  const [workspaceError, setWorkspaceError] = useState('');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dashboard, setDashboard] = useState<DashboardMetrics | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [decisions, setDecisions] = useState<DecisionRecord[]>([]);
  const [tasks, setTasks] = useState<ActionTask[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(null);
  const [studioDocIds, setStudioDocIds] = useState<string[]>([]);
  const [initialScenarioId, setInitialScenarioId] = useState<string | null>(null);

  // Apply theme class on document root
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Global Cmd/Ctrl + K quick jump shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshAll = useCallback(async () => {
    if (signedOut) {
      setLoading(false);
      return;
    }
    try {
      const ws = await api.getWorkspace();
      setWorkspaceError('');
      setHealth(ws.health);
      setProfile(ws.profile);
      setDashboard(ws.dashboard);
      setDocuments(ws.documents);
      setDecisions(ws.decisions);
      setTasks(ws.tasks);
      setAuditLogs(ws.auditLogs);
      if (ws.profile.defaultTheme === 'light' || ws.profile.defaultTheme === 'dark') {
        setTheme(ws.profile.defaultTheme);
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Workspace could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [signedOut]);

  useEffect(() => { void refreshAll(); }, [refreshAll]);

  const handleSignOut = async () => {
    const result = await supabase?.auth.signOut();
    if (result?.error) setWorkspaceError('Sign-out failed. Please retry.');
  };

  const handleSetTheme = async (next: 'dark' | 'light') => {
    setTheme(next);
    try {
      const updated = await api.updateProfile({ defaultTheme: next });
      setProfile(updated);
    } catch {
      // ignore
    }
  };

  const handleCreateAndRunDecision = async (payload: {
    title: string;
    category: DecisionCategory;
    problemStatement: string;
    objectives: string;
    budgetConstraint: string;
    timelineConstraint: string;
    availableResources: string;
    documentIds: string[];
    isIllustrativeSample?: boolean;
  }) => {
    const created = await api.createDecision(payload);
    setSelectedDecisionId(created.id);
    await api.runDecision(created.id);
    await refreshAll();
    setActivePage('workspace');
  };

  const handleToggleDocForStudio = (docId: string) => {
    setStudioDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const handleLoadDemoScenario = () => {
    setInitialScenarioId('msme-india-10l');
    setActivePage('studio');
  };

  const pendingApprovalsCount = decisions.filter((d) => d.status === 'pending_approval').length;
  const openTasksCount = tasks.filter((t) => t.status !== 'completed').length;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative h-screen w-full flex overflow-hidden nirnay-canvas text-slate-900 dark:text-slate-100">
        <div
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden no-print"
          aria-hidden="true"
        >
          <img
            src="/assets/aistudio/image_08e7ae94.png"
            alt=""
            className="w-full h-full object-cover object-center scale-[1.01] select-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#f6f8fc]/70 via-[#f6f8fc]/60 to-[#f6f8fc]/74 dark:from-[#070B14]/38 dark:via-[#070B14]/28 dark:to-[#070B14]/48" />
        </div>

        <Sidebar
          activePage={activePage}
          onSelectPage={setActivePage}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          pendingApprovals={pendingApprovalsCount}
          openTasks={openTasksCount}
        />

        <div className="relative z-10 flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <TopBar
            activePage={activePage}
            onNewDecision={() => setActivePage('studio')}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            userEmail={currentUserEmail}
            profile={profile}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSignOut={() => void handleSignOut()}
          />

          <main className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-7xl mx-auto">
              {workspaceError && <p role="alert">{workspaceError}</p>}
              <AnimatePresence mode="wait">
                <motion.div
                  key={activePage}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activePage === 'dashboard' && (
                    <DashboardPage
                      metrics={dashboard}
                      loading={loading}
                      onNavigate={setActivePage}
                      onOpenDecision={(id, page) => {
                        setSelectedDecisionId(id);
                        setActivePage(page);
                      }}
                      onLoadDemoScenario={handleLoadDemoScenario}
                    />
                  )}

                  {activePage === 'studio' && (
                    <DecisionStudioPage
                      documents={documents}
                      criteriaWeights={profile?.criteriaWeights ?? []}
                      preselectedDocIds={studioDocIds}
                      initialScenarioId={initialScenarioId}
                      onConsumeInitialScenario={() => setInitialScenarioId(null)}
                      onCreateAndRun={handleCreateAndRunDecision}
                      onOpenKnowledgeBase={() => setActivePage('knowledge')}
                    />
                  )}

                  {activePage === 'workspace' && (
                    <AgentWorkspacePage
                      decisions={decisions}
                      selectedDecisionId={selectedDecisionId}
                      onSelectDecision={setSelectedDecisionId}
                      onDecisionUpdated={refreshAll}
                      onOpenReport={(id) => {
                        setSelectedDecisionId(id);
                        setActivePage('reports');
                      }}
                      onOpenStudio={() => setActivePage('studio')}
                    />
                  )}

                  {activePage === 'knowledge' && (
                    <KnowledgeBasePage
                      documents={documents}
                      selectedDocIds={studioDocIds}
                      onToggleDocForStudio={handleToggleDocForStudio}
                      onDocumentsChanged={refreshAll}
                      onProceedToStudio={() => setActivePage('studio')}
                    />
                  )}

                  {activePage === 'reports' && (
                    <DecisionReportsPage
                      decisions={decisions}
                      selectedDecisionId={selectedDecisionId}
                      onSelectDecision={setSelectedDecisionId}
                      onOpenApprovalCenter={(id) => {
                        setSelectedDecisionId(id);
                        setActivePage('approvals');
                      }}
                      onOpenWorkspace={(id) => {
                        setSelectedDecisionId(id);
                        setActivePage('workspace');
                      }}
                    />
                  )}

                  {activePage === 'approvals' && (
                    <ApprovalCenterPage
                      decisions={decisions}
                      profile={profile}
                      selectedDecisionId={selectedDecisionId}
                      onSelectDecision={setSelectedDecisionId}
                      onApprovedAndRefresh={async (id) => {
                        setSelectedDecisionId(id);
                        await refreshAll();
                      }}
                      onOpenReport={(id) => {
                        setSelectedDecisionId(id);
                        setActivePage('reports');
                      }}
                      onOpenActionCenter={() => setActivePage('actions')}
                    />
                  )}

                  {activePage === 'actions' && (
                    <ActionCenterPage
                      tasks={tasks}
                      decisions={decisions}
                      auditLogs={auditLogs}
                      onTasksChanged={refreshAll}
                      onOpenApprovals={() => setActivePage('approvals')}
                    />
                  )}

                  {activePage === 'settings' && (
                    <SettingsPage
                      profile={profile}
                      health={health}
                      theme={theme}
                      onSetTheme={(t) => void handleSetTheme(t)}
                      onProfileUpdated={(updated) => setProfile(updated)}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </main>
        </div>

        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          decisions={decisions}
          onNavigate={setActivePage}
          onOpenDecision={(id, page) => {
            setSelectedDecisionId(id);
            setActivePage(page);
          }}
          onLoadDemo={handleLoadDemoScenario}
        />

        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onSuccess={() => setAuthModalOpen(false)}
        />
      </div>
    </MotionConfig>
  );
}
