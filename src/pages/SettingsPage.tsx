import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Download, Loader2, Server, XCircle } from 'lucide-react';
import type { DecisionCategory, SystemHealth, UserProfile } from '../types/nirnay';
import { CATEGORY_LABELS } from '../data/sampleScenarios';
import { api, downloadTextFile } from '../services/api';

interface SettingsPageProps {
  profile: UserProfile | null;
  health: SystemHealth | null;
  theme: 'dark' | 'light';
  onSetTheme: (theme: 'dark' | 'light') => void;
  onProfileUpdated: (updated: UserProfile) => void;
}

export function SettingsPage({
  profile,
  health,
  theme,
  onSetTheme,
  onProfileUpdated,
}: SettingsPageProps) {
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [organizationName, setOrganizationName] = useState(profile?.organizationName ?? '');
  const [role, setRole] = useState(profile?.role ?? '');
  const [preferredCategory, setPreferredCategory] = useState<DecisionCategory>(
    profile?.preferredCategory ?? 'manufacturing'
  );
  const [enableAutoRevision, setEnableAutoRevision] = useState(
    profile?.enableAutoRevision ?? true
  );
  const [weights, setWeights] = useState(profile?.criteriaWeights ?? []);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName);
      setOrganizationName(profile.organizationName);
      setRole(profile.role);
      setPreferredCategory(profile.preferredCategory);
      setEnableAutoRevision(profile.enableAutoRevision);
      setWeights(profile.criteriaWeights);
    }
  }, [profile]);

  const weightTotal = weights.reduce((sum, w) => sum + Number(w.weight || 0), 0);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      const updated = await api.updateProfile({
        fullName,
        organizationName,
        role,
        defaultTheme: theme,
        preferredCategory,
        enableAutoRevision,
        criteriaWeights: weights,
      });
      onProfileUpdated(updated);
      setSavedMsg('Preferences and scoring weights saved.');
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Server Model & Connection Status */}
      <section className="p-6 rounded-xl nirnay-surface space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Server className="w-4 h-4 text-indigo-500" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Server Model & Runtime Configuration
            </h2>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Keys are strictly server-side
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg liquid-glass-control">
            <div className="text-slate-500 dark:text-slate-400">Configured Gemini Model</div>
            <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-slate-100">
              {health?.model ?? 'gemini-4-hydrogen'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg liquid-glass-control">
            <div className="text-slate-500 dark:text-slate-400">Gemini API Connection</div>
            <div className="mt-1 font-medium flex items-center gap-1.5">
              {health?.geminiConfigured ? (
                <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Connected (Server Env)
                </span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" /> Key Not Set in Env
                </span>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-lg liquid-glass-control">
            <div className="text-slate-500 dark:text-slate-400">Persistence Layer</div>
            <div className="mt-1 font-medium text-slate-900 dark:text-slate-100">
              {health?.supabaseConfigured ? 'Supabase PostgreSQL' : 'Local JSON + Supabase Schema'}
            </div>
          </div>

          <div className="p-3.5 rounded-lg liquid-glass-control">
            <div className="text-slate-500 dark:text-slate-400">API Rate Protection</div>
            <div className="mt-1 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
              {health?.rateLimitMaxPerMinute ?? 20} req / min
            </div>
          </div>
        </div>
      </section>

      {/* Profile, Theme, and Agent Orchestration Config */}
      <form onSubmit={handleSave} className="p-6 rounded-xl nirnay-surface space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Workspace Profile & Agent Preferences
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize theme, reviewer identity, automatic verification revision, and deterministic scoring weights.
            </p>
          </div>
          {savedMsg && (
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {savedMsg}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Reviewer / Lead Name
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Organization Name
            </label>
            <input
              type="text"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Role
            </label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Default Decision Category
            </label>
            <select
              value={preferredCategory}
              onChange={(e) => setPreferredCategory(e.target.value as DecisionCategory)}
              className="w-full px-3 py-2 rounded-lg text-sm liquid-glass-control text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Theme & Auto Revision */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/30 dark:border-white/10">
          <div>
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Interface Theme
            </div>
            <div className="inline-flex p-1 rounded-lg liquid-glass-control">
              <button
                type="button"
                onClick={() => onSetTheme('dark')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'liquid-glass-btn-primary text-white'
                    : 'border border-transparent text-slate-600 dark:text-slate-300'
                }`}
              >
                Dark (Default)
              </button>
              <button
                type="button"
                onClick={() => onSetTheme('light')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                  theme === 'light'
                    ? 'liquid-glass-btn-primary text-white'
                    : 'border border-transparent text-slate-600 dark:text-slate-300'
                }`}
              >
                Light
              </button>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <input
              id="auto-revision-toggle"
              type="checkbox"
              checked={enableAutoRevision}
              onChange={(e) => setEnableAutoRevision(e.target.checked)}
              className="mt-1 w-4 h-4 accent-indigo-600"
            />
            <label htmlFor="auto-revision-toggle" className="text-xs cursor-pointer">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                Enable Verification Auto-Revision Cycle (Max 1)
              </div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically runs at most one revision pass when the Verification Agent flags material contradictions.
              </div>
            </label>
          </div>
        </div>

        {/* Deterministic Criteria Weights */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Deterministic Decision Matrix Weights
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Weights are automatically normalized to 100% during report calculation.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              Sum: {weightTotal}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {weights.map((w, idx) => (
              <div
                key={w.key}
                className="p-3 rounded-lg liquid-glass-control"
              >
                <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate">
                  {w.label}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={w.weight}
                  onChange={(e) => {
                    const next = [...weights];
                    next[idx] = { ...w, weight: Math.max(0, Math.min(100, Number(e.target.value))) };
                    setWeights(next);
                  }}
                  className="mt-1.5 w-full px-2.5 py-1.5 rounded-md text-xs font-mono tabular-nums liquid-glass-control text-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const data = await api.exportWorkspace();
                downloadTextFile('nirnay-ai-workspace-export.json', JSON.stringify(data, null, 2), 'application/json');
              } catch (err) {
                setSavedMsg(err instanceof Error ? err.message : 'Workspace export failed.');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-100 liquid-glass-btn"
          >
            <Download className="w-3.5 h-3.5" />
            Export Full Workspace JSON
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white liquid-glass-btn-primary disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Preferences
          </button>
        </div>
      </form>

      {/* Application Information */}
      <section className="p-6 rounded-xl nirnay-surface text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
        <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
          Nirnay AI · Build2036 Hackathon
        </div>
        <p>Track: Applied AI & Agentic Intelligence · Tagline: Intelligence that reasons, decisions that act.</p>
        <p className="text-slate-500 dark:text-slate-400">
          Architecture: React + Vite + TypeScript + Tailwind CSS + Express + @google/genai + Supabase-ready PostgreSQL schema.
        </p>
      </section>
    </div>
  );
}
