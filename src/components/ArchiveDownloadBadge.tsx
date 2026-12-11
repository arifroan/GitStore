import { Download } from 'lucide-react';
import type { GitHubRelease } from '../types/store';
import { formatCompactNumber } from '../lib/githubApi';

const ZIP_ARCHIVE_PATTERN = /\.zip$/i;
const TAR_ARCHIVE_PATTERN = /\.(tar(\.(gz|xz|bz2|zst|lz|lzma))?|tgz|txz|tbz2?)$/i;

export interface ReleaseArchiveDownloadSummary {
  zipDownloads: number;
  tarDownloads: number;
  zipAssetCount: number;
  tarAssetCount: number;
}

/**
 * Sums GitHub release asset download counts for ZIP and TAR archive artifacts across releases.
 */
export function summarizeReleaseArchiveDownloads(
  releases: GitHubRelease[]
): ReleaseArchiveDownloadSummary {
  let zipDownloads = 0;
  let tarDownloads = 0;
  let zipAssetCount = 0;
  let tarAssetCount = 0;

  for (const release of releases) {
    if (!Array.isArray(release.assets)) continue;
    for (const asset of release.assets) {
      const name = asset?.name ?? '';
      const count =
        typeof asset?.download_count === 'number' &&
        Number.isFinite(asset.download_count) &&
        asset.download_count > 0
          ? asset.download_count
          : 0;

      if (ZIP_ARCHIVE_PATTERN.test(name)) {
        zipDownloads += count;
        zipAssetCount += 1;
      } else if (TAR_ARCHIVE_PATTERN.test(name)) {
        tarDownloads += count;
        tarAssetCount += 1;
      }
    }
  }

  return {
    zipDownloads,
    tarDownloads,
    zipAssetCount,
    tarAssetCount,
  };
}

interface ArchiveDownloadBadgeProps {
  zipDownloads: number;
  tarDownloads: number;
  loading?: boolean;
  onClick?: () => void;
}

export default function ArchiveDownloadBadge({
  zipDownloads,
  tarDownloads,
  loading = false,
  onClick,
}: ArchiveDownloadBadgeProps) {
  const safeZip = Math.max(0, Math.floor(zipDownloads));
  const safeTar = Math.max(0, Math.floor(tarDownloads));
  const totalDownloads = safeZip + safeTar;

  const tooltip = `Total ZIP & TAR archive downloads: ${totalDownloads.toLocaleString(
    'en-US'
  )} (ZIP: ${safeZip.toLocaleString('en-US')} · TAR: ${safeTar.toLocaleString('en-US')})`;

  if (loading) {
    return (
      <div
        aria-label="Loading archive download counts"
        className="mt-3 inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] animate-pulse"
      >
        <div className="w-3.5 h-3.5 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-3.5 w-32 rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-3.5 w-20 rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  }

  const content = (
    <>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <Download
          className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0"
          aria-hidden="true"
        />
        <span className="font-mono font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
          {formatCompactNumber(totalDownloads)}
        </span>
        <span className="text-slate-500 dark:text-slate-400">archive downloads</span>
      </span>

      <span
        className="hidden sm:inline-block h-3.5 w-px bg-slate-200 dark:bg-slate-700"
        aria-hidden="true"
      />

      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
        <span>
          ZIP{' '}
          <strong className="font-semibold text-[#111318] dark:text-slate-200">
            {formatCompactNumber(safeZip)}
          </strong>
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
          ·
        </span>
        <span>
          TAR{' '}
          <strong className="font-semibold text-[#111318] dark:text-slate-200">
            {formatCompactNumber(safeTar)}
          </strong>
        </span>
      </span>
    </>
  );

  const sharedClassName =
    'mt-3 inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] text-xs';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={tooltip}
        aria-label={tooltip}
        className={`${sharedClassName} hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100/80 dark:hover:bg-[#161B28] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] dark:focus-visible:outline-[#60A5FA] transition-colors cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return (
    <div title={tooltip} aria-label={tooltip} className={sharedClassName}>
      {content}
    </div>
  );
}
