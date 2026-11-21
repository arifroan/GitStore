import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { SearchFilterOptions } from '../types/store';

export const EMPTY_SEARCH_FILTERS: SearchFilterOptions = {
  language: '',
  license: '',
  minStars: 0,
};

export const FILTER_LANGUAGES = [
  { value: '', label: 'Any Language' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'rust', label: 'Rust' },
  { value: 'go', label: 'Go' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'c++', label: 'C++' },
  { value: 'swift', label: 'Swift' },
  { value: 'java', label: 'Java' },
  { value: 'zig', label: 'Zig' },
  { value: 'c#', label: 'C#' },
  { value: 'ruby', label: 'Ruby' },
];

export const FILTER_LICENSES = [
  { value: '', label: 'Any License' },
  { value: 'mit', label: 'MIT' },
  { value: 'apache-2.0', label: 'Apache 2.0' },
  { value: 'gpl-3.0', label: 'GPL 3.0' },
  { value: 'gpl-2.0', label: 'GPL 2.0' },
  { value: 'bsd-3-clause', label: 'BSD 3-Clause' },
  { value: 'bsd-2-clause', label: 'BSD 2-Clause' },
  { value: 'mpl-2.0', label: 'MPL 2.0' },
  { value: 'lgpl-3.0', label: 'LGPL 3.0' },
  { value: 'lgpl-2.1', label: 'LGPL 2.1' },
  { value: 'agpl-3.0', label: 'AGPL 3.0' },
  { value: 'isc', label: 'ISC' },
  { value: 'unlicense', label: 'Unlicense' },
  { value: 'cc0-1.0', label: 'CC0 1.0' },
  { value: 'epl-2.0', label: 'EPL 2.0' },
  { value: 'bsl-1.0', label: 'BSL 1.0' },
  { value: 'zlib', label: 'Zlib' },
];

export const FILTER_MIN_STARS = [
  { value: 0, label: 'Any Stars' },
  { value: 500, label: '500+ stars' },
  { value: 1000, label: '1,000+ stars' },
  { value: 5000, label: '5,000+ stars' },
  { value: 10000, label: '10,000+ stars' },
  { value: 50000, label: '50,000+ stars' },
];

export function countActiveSearchFilters(filters: SearchFilterOptions): number {
  let count = 0;
  if (filters.language) count += 1;
  if (filters.license) count += 1;
  if (filters.minStars > 0) count += 1;
  return count;
}

interface AdvancedSearchFiltersProps {
  filters: SearchFilterOptions;
  onChange: (next: SearchFilterOptions) => void;
  onApply?: (next: SearchFilterOptions) => void;
  onReset: () => void;
  variant?: 'hero' | 'results';
}

export default function AdvancedSearchFilters({
  filters,
  onChange,
  onApply,
  onReset,
  variant = 'results',
}: AdvancedSearchFiltersProps) {
  const activeCount = countActiveSearchFilters(filters);

  const handleFieldChange = (patch: Partial<SearchFilterOptions>) => {
    const next = { ...filters, ...patch };
    onChange(next);
    if (variant === 'results' && onApply) {
      onApply(next);
    }
  };

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] ${
        variant === 'hero' ? 'mt-3 p-3.5' : 'mt-5 p-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" />
            <span>Filters</span>
            {activeCount > 0 && (
              <span className="font-mono text-[#1D4ED8] dark:text-[#60A5FA] tabular-nums">
                ({activeCount})
              </span>
            )}
          </div>

          <select
            aria-label="Filter search by programming language"
            value={filters.language}
            onChange={(e) => handleFieldChange({ language: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            {FILTER_LANGUAGES.map((opt) => (
              <option key={opt.value || 'any-lang'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter search by open-source license"
            value={filters.license}
            onChange={(e) => handleFieldChange({ license: e.target.value })}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            {FILTER_LICENSES.map((opt) => (
              <option key={opt.value || 'any-lic'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter search by minimum GitHub stars"
            value={filters.minStars}
            onChange={(e) =>
              handleFieldChange({ minStars: Number.parseInt(e.target.value, 10) || 0 })
            }
            className="px-2.5 py-1.5 text-xs font-medium font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] focus:outline-none cursor-pointer"
          >
            {FILTER_MIN_STARS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}

          {variant === 'hero' && onApply && (
            <button
              type="button"
              onClick={() => onApply(filters)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Apply Filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
