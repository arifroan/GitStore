import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight } from 'lucide-react';
import type { LibraryCollection, LibraryItem, StoreApp } from '../types/store';
import { computeRepoHealth, type HealthTone } from '../lib/repoHealth';
import { formatCompactNumber } from '../lib/githubApi';
import { useTheme } from '../contexts/ThemeContext';

interface LibraryInsightsPanelProps {
  items: LibraryItem[];
  collections: LibraryCollection[];
  curatedApps: StoreApp[];
  scopeLabel: string;
  onInspectRepo: (owner: string, repo: string) => void;
  onFilterLanguage?: (language: string) => void;
  onFilterCategory?: (category: string) => void;
}

const CHART_ACCENT_LIGHT = '#1D4ED8';
const CHART_ACCENT_DARK = '#60A5FA';

const HEALTH_COLORS: Record<HealthTone, { light: string; dark: string; label: string }> = {
  emerald: { light: '#16A34A', dark: '#34D399', label: 'Excellent (A / A+)' },
  blue: { light: '#2563EB', dark: '#60A5FA', label: 'Healthy (B)' },
  amber: { light: '#D97706', dark: '#FBBF24', label: 'Fair (C)' },
  red: { light: '#DC2626', dark: '#F87171', label: 'Needs Care (D)' },
};

export default function LibraryInsightsPanel({
  items,
  collections,
  curatedApps,
  scopeLabel,
  onInspectRepo,
  onFilterLanguage,
  onFilterCategory,
}: LibraryInsightsPanelProps) {
  const { isDark } = useTheme();

  const curatedLookup = useMemo(() => {
    const map = new Map<string, StoreApp>();
    for (const app of curatedApps) {
      map.set(`${app.owner}/${app.repo}`.toLowerCase(), app);
    }
    return map;
  }, [curatedApps]);

  const analytics = useMemo(() => {
    const langCounts = new Map<string, number>();
    const catCounts = new Map<string, number>();
    const healthBuckets: Record<HealthTone, number> = {
      emerald: 0,
      blue: 0,
      amber: 0,
      red: 0,
    };
    const attentionRepos: Array<{
      item: LibraryItem;
      grade: string;
      tier: string;
      score: number;
      lastUpdatedLabel: string;
    }> = [];

    let totalStars = 0;
    let pinnedCount = 0;
    let annotatedCount = 0;

    for (const item of items) {
      totalStars += Number.isFinite(item.stars) ? item.stars : 0;
      if (item.pinned) pinnedCount += 1;
      if ((item.note && item.note.trim().length > 0) || (item.tags && item.tags.length > 0)) {
        annotatedCount += 1;
      }

      const lang = item.language?.trim() || 'Other';
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);

      const cat = item.category?.trim() || 'Developer Tools';
      catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);

      const matched = curatedLookup.get(item.fullName.toLowerCase());
      const syntheticApp: StoreApp = matched ?? {
        id: item.fullName,
        owner: item.owner,
        repo: item.repo,
        name: item.name,
        tagline: item.description,
        description: item.description,
        category: 'Developer Tools',
        platforms: ['linux'],
        language: item.language || 'Multi-language',
        license: 'Unknown',
        stars: item.stars,
        latestVersion: item.defaultBranch || 'main',
        updatedAt: item.savedAt,
        defaultBranch: item.defaultBranch || 'main',
        coverImage: '',
      };
      const health = computeRepoHealth(syntheticApp);
      healthBuckets[health.tone] += 1;
      if (health.tone === 'amber' || health.tone === 'red') {
        attentionRepos.push({
          item,
          grade: health.grade,
          tier: health.tier,
          score: health.score,
          lastUpdatedLabel: health.lastUpdatedLabel,
        });
      }
    }

    const languages = Array.from(langCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);

    const categories = Array.from(catCounts.entries())
      .map(([name, count]) => ({
        name,
        shortName: name.length > 18 ? `${name.slice(0, 17)}…` : name,
        count,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 8);

    const healthSeries = (['emerald', 'blue', 'amber', 'red'] as HealthTone[])
      .map((tone) => ({
        tone,
        name: HEALTH_COLORS[tone].label,
        value: healthBuckets[tone],
        color: isDark ? HEALTH_COLORS[tone].dark : HEALTH_COLORS[tone].light,
      }))
      .filter((entry) => entry.value > 0);

    attentionRepos.sort((a, b) => a.score - b.score);

    const annotatedPct = items.length > 0 ? Math.round((annotatedCount / items.length) * 100) : 0;

    return {
      totalStars,
      pinnedCount,
      annotatedPct,
      languages,
      categories,
      healthSeries,
      attentionRepos: attentionRepos.slice(0, 6),
    };
  }, [items, curatedLookup, isDark]);

  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-10 text-center">
        <p className="font-display text-base font-semibold text-[#111318] dark:text-slate-100">
          No repositories in this view yet
        </p>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Save repositories or widen your filters to inspect language, category, and maintenance health charts.
        </p>
      </div>
    );
  }

  const axisColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? '#1E293B' : '#E2E8F0';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0E121B' : '#FFFFFF',
    border: `1px solid ${isDark ? '#1E293B' : '#E2E8F0'}`,
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#F1F5F9' : '#111318',
  };

  return (
    <div className="space-y-6">
      {/* Flat 4-Metric Summary Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800/80">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Repositories in scope</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {items.length}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
            {scopeLabel}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Pinned favorites</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {analytics.pinnedCount}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {collections.length} {collections.length === 1 ? 'collection' : 'collections'}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Combined GitHub stars</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {formatCompactNumber(analytics.totalStars)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Avg {formatCompactNumber(Math.round(analytics.totalStars / items.length))} / repo
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Curated with notes or tags</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {analytics.annotatedPct}%
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {analytics.languages.length} primary languages
          </div>
        </div>
      </div>

      {/* 2-Column Top Charts: Languages + Categories */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Languages */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5">
          <div className="flex items-baseline justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                Top Languages
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Click any language bar to filter your library.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Top {analytics.languages.length}
            </span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.languages}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={96}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => [`${value} repos`, 'Saved']}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 4, 4, 0]}
                  fill={isDark ? CHART_ACCENT_DARK : CHART_ACCENT_LIGHT}
                  className={onFilterLanguage ? 'cursor-pointer' : ''}
                  onClick={(entry) => {
                    if (onFilterLanguage && entry && typeof entry.name === 'string') {
                      onFilterLanguage(entry.name);
                    }
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category Distribution */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5">
          <div className="flex items-baseline justify-between gap-3 mb-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                Category Distribution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                How your saved software spans domains.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {analytics.categories.length} domains
            </span>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.categories}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={120}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, _name, item) => [
                    `${value} repos`,
                    (item?.payload as { name?: string })?.name ?? 'Category',
                  ]}
                />
                <Bar
                  dataKey="count"
                  radius={[0, 4, 4, 0]}
                  fill={isDark ? '#34D399' : '#0F766E'}
                  className={onFilterCategory ? 'cursor-pointer' : ''}
                  onClick={(entry) => {
                    const fullName = (entry as { name?: string })?.name;
                    if (onFilterCategory && fullName) {
                      onFilterCategory(fullName);
                    }
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Maintenance Health Overview + Actionable Watchlist */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5">
            <h3 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
              Maintenance Health Breakdown
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Graded from release cadence, update recency, and project signals.
            </p>

            <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
              <div className="w-40 h-40 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.healthSeries}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {analytics.healthSeries.map((entry) => (
                        <Cell key={entry.tone} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(value) => [`${value} repos`, 'Count']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="flex-1 w-full space-y-2.5 text-xs">
                {analytics.healthSeries.map((entry) => {
                  const pct = Math.round((entry.value / items.length) * 100);
                  return (
                    <div key={entry.tone} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: entry.color }}
                          aria-hidden="true"
                        />
                        <span className="text-slate-700 dark:text-slate-300 truncate">
                          {entry.name}
                        </span>
                      </div>
                      <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                        {entry.value} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 lg:border-l border-slate-200/80 dark:border-slate-800/80 lg:pl-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h4 className="text-xs font-semibold text-[#111318] dark:text-slate-100">
                  Maintenance Watchlist
                </h4>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {analytics.attentionRepos.length} flagged
              </span>
            </div>

            {analytics.attentionRepos.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 leading-relaxed">
                Every repository in this view currently rates Healthy (B) or better. No stale projects detected.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {analytics.attentionRepos.map(({ item, grade, tier, lastUpdatedLabel }) => (
                  <div
                    key={item.fullName}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onInspectRepo(item.owner, item.repo)}
                        className="text-xs font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors truncate block text-left cursor-pointer"
                      >
                        {item.name}
                      </button>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                        {item.fullName} · Grade {grade} ({tier}) · {lastUpdatedLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectRepo(item.owner, item.repo)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-[#1D4ED8] dark:hover:border-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Alternatives</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
