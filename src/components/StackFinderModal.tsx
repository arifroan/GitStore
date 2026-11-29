import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Compass,
  FolderPlus,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  CollectionColor,
  PlatformId,
  StoreApp,
  StoreCategory,
} from '../types/store';
import { formatCompactNumber } from '../lib/githubApi';
import { computeRepoHealth } from '../lib/repoHealth';

interface StackFinderModalProps {
  open: boolean;
  apps: StoreApp[];
  onClose: () => void;
  onSelectApp: (app: StoreApp) => void;
  onSaveBundleToCollection: (
    title: string,
    color: CollectionColor,
    bundleApps: StoreApp[]
  ) => { collectionName: string; addedCount: number };
}

type GoalId =
  | 'fullstack-web'
  | 'local-ai'
  | 'ai-agents'
  | 'mobile-cross'
  | 'gamedev-3d'
  | 'data-science'
  | 'self-hosted'
  | 'devops-systems';

type LicensePref = 'any' | 'permissive' | 'copyleft';

interface GoalOption {
  id: GoalId;
  label: string;
  description: string;
  categories: Exclude<StoreCategory, 'All Apps'>[];
  keywords: string[];
  collectionName: string;
  color: CollectionColor;
}

const GOAL_OPTIONS: GoalOption[] = [
  {
    id: 'fullstack-web',
    label: 'Full-Stack Web & UI',
    description: 'Frameworks, component systems, APIs, and database ORMs.',
    categories: ['Web & UI Frameworks', 'Databases & Backend', 'Developer Tools'],
    keywords: ['react', 'vite', 'tailwind', 'typescript', 'orm', 'ui', 'http'],
    collectionName: 'My Web Stack',
    color: 'blue',
  },
  {
    id: 'local-ai',
    label: 'Local AI & Open ML',
    description: 'Run LLMs, image models, speech tools, and vector search locally.',
    categories: ['AI & Local ML', 'Data Science & Engineering'],
    keywords: ['llm', 'inference', 'model', 'gpu', 'vector', 'rag', 'whisper'],
    collectionName: 'My Local AI Stack',
    color: 'violet',
  },
  {
    id: 'ai-agents',
    label: 'AI Agents & Automation',
    description: 'Multi-agent orchestration, workflow engines, and coding copilots.',
    categories: ['Automation & AI Agents', 'AI & Local ML', 'Developer Tools'],
    keywords: ['agent', 'workflow', 'automation', 'mcp', 'browser', 'orchestration'],
    collectionName: 'My Agent Stack',
    color: 'emerald',
  },
  {
    id: 'mobile-cross',
    label: 'Mobile & Cross-Platform',
    description: 'Native mobile frameworks, Tauri desktop apps, and shared UI.',
    categories: ['Mobile & Cross-Platform', 'Desktop Apps'],
    keywords: ['flutter', 'react native', 'expo', 'tauri', 'mobile', 'ios', 'android'],
    collectionName: 'My Mobile Stack',
    color: 'blue',
  },
  {
    id: 'gamedev-3d',
    label: 'Game Dev & 3D Graphics',
    description: '2D/3D game engines, WebGPU renderers, shaders, and asset tools.',
    categories: ['Game Dev & 3D Graphics', 'Creative & Media'],
    keywords: ['game', '3d', 'engine', 'webgl', 'shader', 'blender', 'godot'],
    collectionName: 'My Game Dev Stack',
    color: 'rose',
  },
  {
    id: 'data-science',
    label: 'Data Science & Engineering',
    description: 'Arrow dataframes, DuckDB analytics, notebooks, and pipelines.',
    categories: ['Data Science & Engineering', 'Databases & Backend'],
    keywords: ['sql', 'dataframe', 'analytics', 'pipeline', 'warehouse', 'notebook'],
    collectionName: 'My Data Stack',
    color: 'amber',
  },
  {
    id: 'self-hosted',
    label: 'Self-Hosted & Privacy',
    description: 'Own your photos, vaults, analytics, media, and team workspaces.',
    categories: ['Self-Hosted', 'Security & Privacy'],
    keywords: ['self-hosted', 'docker', 'privacy', 'vault', 'encrypted', 'backup'],
    collectionName: 'My Homelab Stack',
    color: 'emerald',
  },
  {
    id: 'devops-systems',
    label: 'DevOps, CLI & Systems',
    description: 'Fast terminal utilities, containers, Kubernetes, and observability.',
    categories: ['DevOps & Cloud', 'CLI & Systems', 'Security & Privacy'],
    keywords: ['terminal', 'cli', 'kubernetes', 'container', 'proxy', 'metrics'],
    collectionName: 'My Systems Stack',
    color: 'slate',
  },
];

const PLATFORM_OPTIONS: Array<{ id: Exclude<PlatformId, 'all'>; label: string }> = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
  { id: 'web', label: 'Web / Cloud' },
  { id: 'android', label: 'Android / Mobile' },
];

const LANGUAGE_OPTIONS = [
  'TypeScript',
  'Python',
  'Rust',
  'Go',
  'C++',
  'Dart',
  'Kotlin',
  'C',
];

function isPermissiveLicense(lic: string): boolean {
  const upper = lic.toUpperCase();
  return (
    upper.includes('MIT') ||
    upper.includes('APACHE') ||
    upper.includes('BSD') ||
    upper.includes('ISC') ||
    upper.includes('ZLIB') ||
    upper.includes('UNLICENSE')
  );
}

function isCopyleftLicense(lic: string): boolean {
  const upper = lic.toUpperCase();
  return upper.includes('GPL') || upper.includes('MPL') || upper.includes('EUPL');
}

interface ScoredRecommendation {
  app: StoreApp;
  score: number;
  reasons: string[];
  grade: string;
}

export default function StackFinderModal({
  open,
  apps,
  onClose,
  onSelectApp,
  onSaveBundleToCollection,
}: StackFinderModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [selectedGoal, setSelectedGoal] = useState<GoalId>('fullstack-web');
  const [selectedPlatforms, setSelectedPlatforms] = useState<Exclude<PlatformId, 'all'>[]>([
    'macos',
    'linux',
  ]);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [licensePref, setLicensePref] = useState<LicensePref>('any');
  const [checkedRepoIds, setCheckedRepoIds] = useState<Set<string>>(new Set());
  const [saveOutcome, setSaveOutcome] = useState<{
    collectionName: string;
    addedCount: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeGoal = useMemo(
    () => GOAL_OPTIONS.find((g) => g.id === selectedGoal) ?? GOAL_OPTIONS[0],
    [selectedGoal]
  );

  const recommendations: ScoredRecommendation[] = useMemo(() => {
    const scored: ScoredRecommendation[] = apps.map((app) => {
      let score = 0;
      const reasons: string[] = [];

      // 1. Primary goal category match (strongest signal)
      const catIndex = activeGoal.categories.indexOf(app.category);
      if (catIndex === 0) {
        score += 48;
        reasons.push(app.category);
      } else if (catIndex === 1) {
        score += 34;
        reasons.push(app.category);
      } else if (catIndex >= 2) {
        score += 24;
        reasons.push(app.category);
      }

      // Keyword affinity bonus
      const text = `${app.name} ${app.tagline} ${app.description}`.toLowerCase();
      let keywordHits = 0;
      for (const kw of activeGoal.keywords) {
        if (text.includes(kw)) keywordHits += 1;
      }
      score += Math.min(keywordHits * 5, 15);

      // 2. Platform overlap
      if (selectedPlatforms.length > 0) {
        const matchedPlatforms = selectedPlatforms.filter((p) => app.platforms.includes(p));
        if (matchedPlatforms.length > 0) {
          score += Math.round((matchedPlatforms.length / selectedPlatforms.length) * 16);
          if (matchedPlatforms.length === selectedPlatforms.length) {
            reasons.push('Matches all platforms');
          }
        }
      }

      // 3. Language preference
      if (selectedLanguages.length > 0) {
        const langMatch = selectedLanguages.some(
          (lang) => app.language.toLowerCase() === lang.toLowerCase()
        );
        if (langMatch) {
          score += 18;
          reasons.push(app.language);
        }
      }

      // 4. License preference
      if (licensePref === 'permissive') {
        if (isPermissiveLicense(app.license)) {
          score += 14;
          reasons.push(app.license);
        } else {
          score -= 12;
        }
      } else if (licensePref === 'copyleft') {
        if (isCopyleftLicense(app.license)) {
          score += 14;
          reasons.push(app.license);
        }
      }

      // 5. Maintenance health & community adoption tie-breaker
      const health = computeRepoHealth(app);
      score += Math.round(health.score * 0.12);
      if (app.stars >= 40000) score += 6;
      else if (app.stars >= 15000) score += 3;

      if (reasons.length === 0) {
        reasons.push(app.category);
      }

      return {
        app,
        score,
        reasons: reasons.slice(0, 3),
        grade: health.grade,
      };
    });

    return scored
      .sort((a, b) => b.score - a.score || b.app.stars - a.app.stars)
      .slice(0, 8);
  }, [apps, activeGoal, selectedPlatforms, selectedLanguages, licensePref]);

  // Keep checked set synced when entering results step
  useEffect(() => {
    if (step === 5) {
      setCheckedRepoIds(new Set(recommendations.map((r) => r.app.id)));
      setSaveOutcome(null);
    }
  }, [step, recommendations]);

  if (!open) return null;

  const togglePlatform = (p: Exclude<PlatformId, 'all'>) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  };

  const toggleLanguage = (lang: string) => {
    setSelectedLanguages((prev) =>
      prev.includes(lang) ? prev.filter((item) => item !== lang) : [...prev, lang]
    );
  };

  const toggleCheckedRepo = (id: string) => {
    setCheckedRepoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveSelected = () => {
    const selectedApps = recommendations
      .map((r) => r.app)
      .filter((app) => checkedRepoIds.has(app.id));
    if (selectedApps.length === 0) return;
    const outcome = onSaveBundleToCollection(
      activeGoal.collectionName,
      activeGoal.color,
      selectedApps
    );
    setSaveOutcome(outcome);
  };

  const handleReset = () => {
    setStep(1);
    setSelectedGoal('fullstack-web');
    setSelectedPlatforms(['macos', 'linux']);
    setSelectedLanguages([]);
    setLicensePref('any');
    setSaveOutcome(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stack-finder-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0E14]/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
            <h2
              id="stack-finder-title"
              className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 truncate"
            >
              Interactive Stack Finder
            </h2>
            <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
              {step <= 4 ? `Step ${step} of 4` : 'Recommended Stack'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Stack Finder"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="h-1 bg-slate-100 dark:bg-slate-800 w-full">
          <div
            className="h-full bg-[#1D4ED8] dark:bg-[#3B82F6] transition-all duration-300"
            style={{ width: `${(step / 5) * 100}%` }}
          />
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {step === 1 && (
            <div>
              <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                What are you building next?
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Choose your primary focus so we can rank the strongest open-source tools across all {apps.length} repositories.
              </p>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GOAL_OPTIONS.map((goal) => {
                  const active = selectedGoal === goal.id;
                  return (
                    <button
                      key={goal.id}
                      type="button"
                      onClick={() => setSelectedGoal(goal.id)}
                      className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 dark:border-[#60A5FA] dark:bg-[#3B82F6]/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                          {goal.label}
                        </span>
                        {active && (
                          <Check className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {goal.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 2 && (
            <div>
              <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                Which platforms do you target?
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Select one or more operating systems or deployment targets (leave blank for all).
              </p>

              <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
                {PLATFORM_OPTIONS.map((opt) => {
                  const active = selectedPlatforms.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => togglePlatform(opt.id)}
                      aria-pressed={active}
                      className={`px-4 py-3.5 rounded-xl border text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#3B82F6]/10 dark:text-[#60A5FA]'
                          : 'border-slate-200 dark:border-slate-800 text-[#111318] dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                Any preferred programming languages?
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Optional — pick languages to prioritize, or skip to see the best tools regardless of language.
              </p>

              <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {LANGUAGE_OPTIONS.map((lang) => {
                  const active = selectedLanguages.includes(lang);
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => toggleLanguage(lang)}
                      aria-pressed={active}
                      className={`px-3.5 py-2.5 rounded-lg border text-xs font-mono font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#3B82F6]/10 dark:text-[#60A5FA]'
                          : 'border-slate-200 dark:border-slate-800 text-[#111318] dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <span>{lang}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {selectedLanguages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedLanguages([])}
                  className="mt-3 text-xs text-slate-500 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  Clear language filter
                </button>
              )}
            </div>
          )}

          {step === 4 && (
            <div>
              <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                License preference
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Filter for commercial-friendly permissive licenses or include all open-source licenses.
              </p>

              <div className="mt-5 space-y-3">
                {(
                  [
                    {
                      id: 'any',
                      title: 'Any Open-Source License',
                      desc: 'Rank purely by capability, health grade, and ecosystem fit.',
                    },
                    {
                      id: 'permissive',
                      title: 'Permissive Preferred (MIT, Apache-2.0, BSD)',
                      desc: 'Boost commercially permissive licenses ideal for proprietary and startup stacks.',
                    },
                    {
                      id: 'copyleft',
                      title: 'Copyleft & Reciprocal (GPL, AGPL, MPL)',
                      desc: 'Prioritize strong copyleft projects built for open digital commons.',
                    },
                  ] as const
                ).map((opt) => {
                  const active = licensePref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLicensePref(opt.id)}
                      className={`w-full p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 dark:border-[#60A5FA] dark:bg-[#3B82F6]/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                          {opt.title}
                        </span>
                        {active && (
                          <Check className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 5 && (
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
                    Your tailored {activeGoal.label} stack
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Select the repositories you want to keep and save them directly into “{activeGoal.collectionName}”.
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {checkedRepoIds.size} of {recommendations.length} selected
                </span>
              </div>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-200 dark:border-slate-800">
                {recommendations.map((rec) => {
                  const checked = checkedRepoIds.has(rec.app.id);
                  return (
                    <div
                      key={rec.app.id}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <label className="flex items-start gap-3 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCheckedRepo(rec.app.id)}
                          className="mt-1 rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8] cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-[#111318] dark:text-slate-100">
                              {rec.app.name}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                              {rec.app.id}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              · Grade {rec.grade} · ★ {formatCompactNumber(rec.app.stars)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                            {rec.app.tagline}
                          </p>
                          <div className="mt-1 text-[11px] font-mono text-[#1D4ED8] dark:text-[#60A5FA]">
                            Matches: {rec.reasons.join(' · ')}
                          </div>
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectApp(rec.app);
                        }}
                        aria-label={`Inspect ${rec.app.name}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {saveOutcome && (
                <div className="mt-4 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>
                    {saveOutcome.addedCount > 0
                      ? `Saved ${saveOutcome.addedCount} repositories to collection “${saveOutcome.collectionName}”.`
                      : `All selected repositories are already in “${saveOutcome.collectionName}”.`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] flex items-center justify-between gap-3">
          {step === 1 ? (
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : 1))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              {step === 5 && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-500 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Start Over</span>
                </button>
              )}
            </div>
          )}

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s < 5 ? ((s + 1) as 1 | 2 | 3 | 4 | 5) : 5))}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{step === 4 ? 'Build My Stack' : 'Continue'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={checkedRepoIds.size === 0}
              onClick={handleSaveSelected}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Save Selected Stack ({checkedRepoIds.size})</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
