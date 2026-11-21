import { useState } from 'react';
import { ArrowUpRight, Bookmark, Check, Download, Package } from 'lucide-react';
import type { StoreApp } from '../types/store';
import { formatCompactNumber, getSourceZipUrl } from '../lib/githubApi';

interface AppCardProps {
  app: StoreApp;
  isSaved: boolean;
  onSelect: (app: StoreApp) => void;
  onToggleSave: (app: StoreApp) => void;
}

export default function AppCard({
  app,
  isSaved,
  onSelect,
  onToggleSave,
}: AppCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <article className="group flex flex-col bg-white dark:bg-[#121620] border border-slate-200/90 dark:border-slate-800 rounded-xl overflow-hidden transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-slate-700">
      {/* 4:3 visual lead */}
      <button
        type="button"
        onClick={() => onSelect(app)}
        className="relative aspect-[4/3] w-full bg-[#ECEFF4] dark:bg-[#191F2C] overflow-hidden text-left cursor-pointer"
      >
        {!imgError && app.coverImage ? (
          <img
            src={app.coverImage}
            alt={`${app.name} open-source application showcase`}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-500 dark:text-slate-400 p-6">
            <Package className="w-8 h-8 mb-2 stroke-[1.5]" />
            <span className="font-display text-sm font-semibold text-slate-700 dark:text-slate-200">{app.name}</span>
          </div>
        )}
        <div
          className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/65 via-black/25 to-transparent pointer-events-none"
          aria-hidden="true"
        />
        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs text-white/95 font-mono tabular-nums">
          <span className="truncate max-w-[70%]">{app.owner}/{app.repo}</span>
          <span className="shrink-0">{app.latestVersion}</span>
        </div>
      </button>

      {/* Card body: uniform field order & clean unboxed metadata */}
      <div className="flex flex-col flex-1 p-5">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1.5 truncate">
          <span>{app.category}</span>
          <span aria-hidden="true">·</span>
          <span>{app.language}</span>
          <span aria-hidden="true">·</span>
          <span>{app.license}</span>
        </div>

        <button
          type="button"
          onClick={() => onSelect(app)}
          className="text-left group/title cursor-pointer"
        >
          <h3 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100 group-hover/title:text-[#1D4ED8] dark:group-hover/title:text-[#60A5FA] transition-colors truncate">
            {app.name}
          </h3>
        </button>

        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2 flex-1">
          {app.tagline}
        </p>

        {/* Bottom baseline metrics + working actions */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
          <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {formatCompactNumber(app.stars)} stars
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleSave(app)}
              aria-label={isSaved ? `Remove ${app.name} from library` : `Save ${app.name} to library`}
              className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors cursor-pointer ${
                isSaved
                  ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/8 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA]'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
              title={isSaved ? 'Saved in Library' : 'Save to Library'}
            >
              {isSaved ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
            </button>

            <a
              href={getSourceZipUrl(app.owner, app.repo, app.defaultBranch)}
              rel="noopener noreferrer"
              aria-label={`Download ${app.name} source zip`}
              title="Download source ZIP"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              <Download className="w-4 h-4" />
            </a>

            <button
              type="button"
              onClick={() => onSelect(app)}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-[#111318] dark:text-slate-100 bg-[#F1F3F7] dark:bg-[#1B2230] hover:bg-[#1D4ED8] dark:hover:bg-[#2563EB] hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>View</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
