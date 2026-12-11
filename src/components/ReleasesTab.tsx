import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitCompareArrows,
  Package,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { GitHubRelease } from '../types/store';
import {
  formatCompactNumber,
  formatRelativeDate,
  formatShortDate,
  getSourceTarUrl,
  getSourceZipUrl,
  toSafeExternalUrl,
} from '../lib/githubApi';
import { detectUserOS, type DetectedOS } from '../lib/installSuggestions';
import {
  buildGitHubCompareUrl,
  buildPredecessorTagMap,
  extractReleaseSummaryPreview,
  getDefaultReleasePlatformFilter,
  prepareReleaseAssets,
  RELEASE_PLATFORM_SHORT_LABELS,
  summarizeReleaseTelemetry,
  sumReleaseDownloads,
  type PreparedReleaseAsset,
  type ReleasePlatformFilter,
} from '../lib/releaseHelpers';
import SafeMarkdown from './SafeMarkdown';

interface ReleasesTabProps {
  owner: string;
  repo: string;
  defaultBranch: string;
  releases: GitHubRelease[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const INITIAL_TIMELINE_VISIBLE = 8;
const TIMELINE_PAGE_SIZE = 10;
const INITIAL_VISIBLE_ASSETS = 10;
const SPOTLIGHT_NOTES_LIMIT = 2200;

async function copyUrlWithFallback(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      return document.execCommand('copy');
    } finally {
      textarea.remove();
    }
  }
}

interface ReleaseArtifactsPanelProps {
  assets: GitHubRelease['assets'];
  detectedOS: DetectedOS;
  compact?: boolean;
}

const ReleaseArtifactsPanel = memo(function ReleaseArtifactsPanel({
  assets,
  detectedOS,
  compact = false,
}: ReleaseArtifactsPanelProps) {
  const { prepared, platformCounts, availablePlatforms } = useMemo(
    () => prepareReleaseAssets(assets),
    [assets]
  );

  const [selectedPlatform, setSelectedPlatform] = useState<ReleasePlatformFilter>(() =>
    getDefaultReleasePlatformFilter(platformCounts, detectedOS)
  );
  const [showAllAssets, setShowAllAssets] = useState(false);
  const [copiedAssetId, setCopiedAssetId] = useState<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activePlatform: ReleasePlatformFilter =
    selectedPlatform === 'all' || (platformCounts.get(selectedPlatform) ?? 0) > 0
      ? selectedPlatform
      : 'all';

  const filteredAssets = useMemo<PreparedReleaseAsset[]>(() => {
    if (activePlatform === 'all') return prepared;
    return prepared.filter((asset) => asset.platform === activePlatform);
  }, [prepared, activePlatform]);

  const visibleAssets = useMemo(
    () => (showAllAssets ? filteredAssets : filteredAssets.slice(0, INITIAL_VISIBLE_ASSETS)),
    [filteredAssets, showAllAssets]
  );

  const hiddenCount = Math.max(0, filteredAssets.length - visibleAssets.length);

  const handleCopyAssetUrl = useCallback(async (asset: PreparedReleaseAsset) => {
    if (!asset.dlUrl) return;
    const ok = await copyUrlWithFallback(asset.dlUrl);
    if (ok) {
      setCopiedAssetId(asset.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedAssetId(null);
        copyTimerRef.current = null;
      }, 2000);
    }
  }, []);

  if (prepared.length === 0) return null;

  const showOsFilterBar = availablePlatforms.length > 1;

  return (
    <div>
      {showOsFilterBar && (
        <div
          className={`${
            compact ? 'px-4 sm:px-5 py-2.5' : 'px-5 sm:px-6 py-3'
          } bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5`}
        >
          <div
            role="group"
            aria-label="Filter release artifacts by platform"
            className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-slate-200/60 dark:bg-[#161C29] border border-slate-200/80 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedPlatform('all');
                setShowAllAssets(false);
              }}
              aria-pressed={activePlatform === 'all'}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                activePlatform === 'all'
                  ? 'bg-white dark:bg-[#232C3F] text-[#111318] dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
              }`}
            >
              All ({prepared.length})
            </button>
            {availablePlatforms.map((platform) => {
              const count = platformCounts.get(platform) ?? 0;
              const isSelected = activePlatform === platform;
              return (
                <button
                  key={platform}
                  type="button"
                  onClick={() => {
                    setSelectedPlatform(platform);
                    setShowAllAssets(false);
                  }}
                  aria-pressed={isSelected}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                    isSelected
                      ? 'bg-white dark:bg-[#232C3F] text-[#1D4ED8] dark:text-[#60A5FA] shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                  }`}
                >
                  {RELEASE_PLATFORM_SHORT_LABELS[platform]} ({count})
                </button>
              );
            })}
          </div>

          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {filteredAssets.length} {filteredAssets.length === 1 ? 'artifact' : 'artifacts'}
          </span>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#FAFBFD] dark:bg-[#0D1119] border-b border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              <th className={`py-2.5 ${compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'} font-medium`}>
                Artifact
              </th>
              <th className="py-2.5 px-3 font-medium">Platform</th>
              <th className="py-2.5 px-3 font-medium text-right">Size</th>
              <th className="py-2.5 px-3 font-medium text-right">Downloads</th>
              <th
                className={`py-2.5 ${
                  compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'
                } font-medium text-right`}
              >
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
            {visibleAssets.map((asset) => {
              const isCopied = copiedAssetId === asset.id;
              return (
                <tr
                  key={asset.id}
                  className="hover:bg-[#F8F9FB]/80 dark:hover:bg-[#171D2B]/70 transition-colors"
                >
                  <td
                    className={`py-2.5 ${
                      compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'
                    } font-mono text-xs text-[#111318] dark:text-slate-100 max-w-[230px] sm:max-w-[280px] truncate`}
                    title={asset.name}
                  >
                    {asset.name}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {RELEASE_PLATFORM_SHORT_LABELS[asset.platform]}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-mono text-slate-600 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                    {asset.sizeLabel}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-mono text-slate-500 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                    {asset.downloadsLabel}
                  </td>
                  <td
                    className={`py-2.5 ${
                      compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'
                    } text-right whitespace-nowrap`}
                  >
                    {asset.dlUrl && (
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyAssetUrl(asset)}
                          aria-label={`Copy download URL for ${asset.name}`}
                          title="Copy direct download URL"
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                            isCopied
                              ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{isCopied ? 'Copied' : 'Copy URL'}</span>
                        </button>
                        <a
                          href={asset.dlUrl}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Download</span>
                        </a>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filteredAssets.length > INITIAL_VISIBLE_ASSETS && (
        <div
          className={`${
            compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'
          } py-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B]`}
        >
          <button
            type="button"
            onClick={() => setShowAllAssets((prev) => !prev)}
            className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
          >
            {showAllAssets
              ? `Show fewer artifacts (${INITIAL_VISIBLE_ASSETS} of ${filteredAssets.length})`
              : `Show all ${filteredAssets.length} artifacts (+${hiddenCount} more)`}
          </button>
        </div>
      )}
    </div>
  );
});

interface LatestReleaseSpotlightProps {
  release: GitHubRelease;
  previousTag?: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  detectedOS: DetectedOS;
}

const LatestReleaseSpotlight = memo(function LatestReleaseSpotlight({
  release,
  previousTag,
  owner,
  repo,
  defaultBranch,
  detectedOS,
}: LatestReleaseSpotlightProps) {
  const [notesExpanded, setNotesExpanded] = useState(false);

  const safeReleaseUrl = useMemo(() => toSafeExternalUrl(release.html_url), [release.html_url]);
  const compareUrl = useMemo(
    () => (previousTag ? buildGitHubCompareUrl(owner, repo, previousTag, release.tag_name) : null),
    [owner, repo, previousTag, release.tag_name]
  );
  const totalDownloads = useMemo(() => sumReleaseDownloads(release), [release]);
  const publishedRelative = useMemo(
    () => formatRelativeDate(release.published_at),
    [release.published_at]
  );
  const publishedDate = useMemo(
    () => formatShortDate(release.published_at),
    [release.published_at]
  );

  const isTruncatable = Boolean(release.body && release.body.length > SPOTLIGHT_NOTES_LIMIT);
  const displayedBody = useMemo(() => {
    if (!release.body) return '';
    return isTruncatable && !notesExpanded
      ? release.body.slice(0, SPOTLIGHT_NOTES_LIMIT)
      : release.body;
  }, [release.body, isTruncatable, notesExpanded]);

  return (
    <section
      aria-label="Latest release spotlight"
      className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Spotlight Header */}
      <div className="px-5 sm:px-6 py-5 border-b border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums">
            <span
              className={
                release.prerelease
                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                  : 'font-semibold text-emerald-700 dark:text-emerald-400'
              }
            >
              {release.prerelease ? 'Latest pre-release' : 'Latest stable'}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="font-semibold text-[#111318] dark:text-slate-100">
              {release.tag_name}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400" title={publishedDate}>
              Published {publishedRelative}
            </span>
            {(release.assets?.length ?? 0) > 0 && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {release.assets.length} {release.assets.length === 1 ? 'artifact' : 'artifacts'}
                </span>
              </>
            )}
            {totalDownloads > 0 && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {formatCompactNumber(totalDownloads)} downloads
                </span>
              </>
            )}
          </div>

          <h2 className="mt-1.5 font-display text-xl font-semibold tracking-tight text-[#111318] dark:text-slate-100 break-words">
            {release.name || release.tag_name}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {compareUrl && previousTag && (
            <a
              href={compareUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`View commit and file diff from ${previousTag} to ${release.tag_name} on GitHub`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0"
            >
              <GitCompareArrows className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="font-mono text-[11px] max-w-[180px] truncate">
                Diff {previousTag}..{release.tag_name}
              </span>
            </a>
          )}
          {safeReleaseUrl && (
            <a
              href={safeReleaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      {/* OS-Filtered Artifacts */}
      {(release.assets?.length ?? 0) > 0 && (
        <ReleaseArtifactsPanel assets={release.assets} detectedOS={detectedOS} />
      )}

      {/* Spotlight Release Notes */}
      {displayedBody && (
        <div className="px-5 sm:px-6 py-5 border-t border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B]">
          <SafeMarkdown
            content={displayedBody}
            owner={owner}
            repo={repo}
            branch={defaultBranch}
            idPrefix={`release-spotlight-${release.id}`}
          />
          {isTruncatable && (
            <button
              type="button"
              onClick={() => setNotesExpanded((prev) => !prev)}
              className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
            >
              <span>
                {notesExpanded ? 'Show shorter release notes' : 'Show full changelog text'}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  notesExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      )}
    </section>
  );
});

interface TimelineReleaseItemProps {
  rel: GitHubRelease;
  previousTag?: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  detectedOS: DetectedOS;
  isLast: boolean;
}

const TimelineReleaseItem = memo(function TimelineReleaseItem({
  rel,
  previousTag,
  owner,
  repo,
  defaultBranch,
  detectedOS,
  isLast,
}: TimelineReleaseItemProps) {
  const [expandedPanel, setExpandedPanel] = useState<'none' | 'notes' | 'artifacts'>('none');

  const safeReleaseUrl = useMemo(() => toSafeExternalUrl(rel.html_url), [rel.html_url]);
  const compareUrl = useMemo(
    () => (previousTag ? buildGitHubCompareUrl(owner, repo, previousTag, rel.tag_name) : null),
    [owner, repo, previousTag, rel.tag_name]
  );
  const totalDownloads = useMemo(() => sumReleaseDownloads(rel), [rel]);
  const publishedRelative = useMemo(() => formatRelativeDate(rel.published_at), [rel.published_at]);
  const publishedDate = useMemo(() => formatShortDate(rel.published_at), [rel.published_at]);
  const summaryPreview = useMemo(() => extractReleaseSummaryPreview(rel.body), [rel.body]);

  const hasNotes = Boolean(rel.body && rel.body.trim().length > 0);
  const hasAssets = (rel.assets?.length ?? 0) > 0;
  const distinctTitle =
    rel.name && rel.name.trim() && rel.name.trim() !== rel.tag_name.trim()
      ? rel.name.trim()
      : null;

  const togglePanel = (panel: 'notes' | 'artifacts') => {
    setExpandedPanel((curr) => (curr === panel ? 'none' : panel));
  };

  return (
    <li className="relative pl-6 sm:pl-7 pb-5 last:pb-0 [content-visibility:auto] [contain-intrinsic-size:auto_150px]">
      {/* Timeline rail connector */}
      {!isLast && (
        <span
          aria-hidden="true"
          className="absolute left-[7px] top-5 bottom-0 w-px bg-slate-200 dark:bg-slate-800"
        />
      )}
      {/* Timeline node */}
      <span
        aria-hidden="true"
        className={`absolute left-0 top-4 w-[15px] h-[15px] rounded-full border-2 bg-white dark:bg-[#0B0E14] ${
          rel.prerelease
            ? 'border-amber-500/80 dark:border-amber-400/80'
            : 'border-slate-300 dark:border-slate-600'
        }`}
      />

      <article className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden transition-colors">
        <div className="px-4 sm:px-5 py-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums">
                <span className="font-semibold text-[#111318] dark:text-slate-100">
                  {rel.tag_name}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400" title={publishedDate}>
                  {publishedRelative}
                </span>
                <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
                  {publishedDate}
                </span>
                {rel.prerelease && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      Pre-release
                    </span>
                  </>
                )}
                {totalDownloads > 0 && (
                  <>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {formatCompactNumber(totalDownloads)} downloads
                    </span>
                  </>
                )}
              </div>

              {distinctTitle && (
                <h3 className="mt-1 font-display text-sm sm:text-[15px] font-semibold text-[#111318] dark:text-slate-100 break-words">
                  {distinctTitle}
                </h3>
              )}

              {summaryPreview && expandedPanel !== 'notes' && (
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                  {summaryPreview}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {compareUrl && previousTag && (
                <a
                  href={compareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Compare ${previousTag} to ${rel.tag_name} on GitHub`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700/90 bg-[#F8F9FB] dark:bg-[#0E121B] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0"
                >
                  <GitCompareArrows className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="font-mono max-w-[130px] truncate">Compare</span>
                </a>
              )}
              {safeReleaseUrl && (
                <a
                  href={safeReleaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${rel.tag_name} on GitHub`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>GitHub</span>
                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {/* Interactive Disclosure Controls */}
          {(hasAssets || hasNotes) && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-2">
              {hasAssets && (
                <button
                  type="button"
                  onClick={() => togglePanel('artifacts')}
                  aria-expanded={expandedPanel === 'artifacts'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    expandedPanel === 'artifacts'
                      ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Package className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Artifacts ({rel.assets.length})
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      expandedPanel === 'artifacts' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}

              {hasNotes && (
                <button
                  type="button"
                  onClick={() => togglePanel('notes')}
                  aria-expanded={expandedPanel === 'notes'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    expandedPanel === 'notes'
                      ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Release notes</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      expandedPanel === 'notes' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>
          )}
        </div>

        {/* On-Demand Artifacts Drawer */}
        {expandedPanel === 'artifacts' && hasAssets && (
          <div className="border-t border-slate-200/80 dark:border-slate-800/80">
            <ReleaseArtifactsPanel assets={rel.assets} detectedOS={detectedOS} compact />
          </div>
        )}

        {/* On-Demand Release Notes Drawer */}
        {expandedPanel === 'notes' && hasNotes && rel.body && (
          <div className="px-4 sm:px-5 py-4 border-t border-slate-200/80 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0E121B]">
            <SafeMarkdown
              content={rel.body}
              owner={owner}
              repo={repo}
              branch={defaultBranch}
              idPrefix={`release-timeline-${rel.id}`}
            />
          </div>
        )}
      </article>
    </li>
  );
});

const ReleasesTab = memo(function ReleasesTab({
  owner,
  repo,
  defaultBranch,
  releases,
  loading,
  error = null,
  onRetry,
}: ReleasesTabProps) {
  const detectedOS = useMemo<DetectedOS>(() => detectUserOS(), []);
  const [visibleCount, setVisibleCount] = useState(INITIAL_TIMELINE_VISIBLE);
  const [filterQuery, setFilterQuery] = useState('');
  const [hidePrereleases, setHidePrereleases] = useState(false);

  const telemetry = useMemo(() => summarizeReleaseTelemetry(releases), [releases]);
  const predecessorMap = useMemo(() => buildPredecessorTagMap(releases), [releases]);

  const historicalReleases = useMemo(() => {
    if (!telemetry.spotlightRelease) return [];
    const spotlightId = telemetry.spotlightRelease.id;
    return releases.filter((rel) => rel.id !== spotlightId);
  }, [releases, telemetry.spotlightRelease]);

  const hasHistoricalPrereleases = useMemo(
    () => historicalReleases.some((r) => r.prerelease),
    [historicalReleases]
  );

  const filteredTimeline = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return historicalReleases.filter((rel) => {
      if (hidePrereleases && rel.prerelease) return false;
      if (!q) return true;
      return (
        rel.tag_name.toLowerCase().includes(q) ||
        (rel.name || '').toLowerCase().includes(q)
      );
    });
  }, [historicalReleases, filterQuery, hidePrereleases]);

  const visibleTimeline = useMemo(
    () => filteredTimeline.slice(0, visibleCount),
    [filteredTimeline, visibleCount]
  );

  const remainingCount = Math.max(0, filteredTimeline.length - visibleTimeline.length);

  if (loading && releases.length === 0) {
    return (
      <div className="space-y-5" role="status" aria-label="Loading GitHub releases">
        {/* Skeleton Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-pulse">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="bg-white dark:bg-[#121620] px-4 py-3.5 space-y-2">
              <div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-5 w-24 rounded bg-slate-200/80 dark:bg-slate-800/80" />
            </div>
          ))}
        </div>
        {/* Skeleton Spotlight */}
        <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 animate-pulse">
          <div className="h-3.5 w-48 rounded bg-slate-100 dark:bg-slate-800" />
          <div className="h-6 w-64 rounded bg-slate-200/80 dark:bg-slate-800/80" />
          <div className="h-36 w-full rounded-lg bg-slate-100/80 dark:bg-slate-800/50" />
        </div>
      </div>
    );
  }

  if (error && releases.length === 0) {
    const githubReleasesUrl = toSafeExternalUrl(
      `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases`
    );
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <AlertCircle
            className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
              Unable to load releases right now
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{error}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry loading releases</span>
                </button>
              )}
              {githubReleasesUrl && (
                <a
                  href={githubReleasesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap"
                >
                  <span>Open on GitHub</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (releases.length === 0) {
    return (
      <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8">
        <h2 className="font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
          No tagged binary releases found
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          This repository distributes software directly from its source branch ({defaultBranch}). Download the full source archive below.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <a
            href={getSourceZipUrl(owner, repo, defaultBranch)}
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Source ZIP</span>
          </a>
          <a
            href={getSourceTarUrl(owner, repo, defaultBranch)}
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Source TAR.GZ</span>
          </a>
        </div>
      </div>
    );
  }

  const spotlight = telemetry.spotlightRelease;

  return (
    <div className="space-y-6">
      {/* 1. Release Telemetry Strip */}
      <div
        role="region"
        aria-label="Release summary metrics"
        className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
      >
        <div className="bg-white dark:bg-[#121620] px-4 py-3.5 min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Latest version</div>
          <div
            className="mt-1 font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 truncate tabular-nums"
            title={spotlight?.tag_name}
          >
            {spotlight?.tag_name || '—'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#121620] px-4 py-3.5 min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Releases loaded</div>
          <div className="mt-1 font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {telemetry.totalReleases}
            {telemetry.prereleaseCount > 0 && (
              <span className="ml-1.5 text-[11px] font-normal text-slate-400 dark:text-slate-500">
                ({telemetry.stableCount} stable)
              </span>
            )}
          </div>
        </div>
        <div className="bg-white dark:bg-[#121620] px-4 py-3.5 min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Asset downloads</div>
          <div className="mt-1 font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {telemetry.totalDownloads > 0 ? formatCompactNumber(telemetry.totalDownloads) : 'Source only'}
          </div>
        </div>
        <div className="bg-white dark:bg-[#121620] px-4 py-3.5 min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Release cadence</div>
          <div className="mt-1 font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 tabular-nums">
            {telemetry.cadenceLabel}
          </div>
        </div>
      </div>

      {/* 2. Latest Release Spotlight */}
      {spotlight && (
        <LatestReleaseSpotlight
          key={spotlight.id}
          release={spotlight}
          previousTag={predecessorMap.get(spotlight.id)}
          owner={owner}
          repo={repo}
          defaultBranch={defaultBranch}
          detectedOS={detectedOS}
        />
      )}

      {/* 3. Chronological Release History Timeline */}
      {historicalReleases.length > 0 && (
        <section aria-label="Earlier releases timeline" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-baseline gap-2">
              <h3 className="font-display text-sm font-semibold text-[#111318] dark:text-slate-100">
                Release History
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredTimeline.length} earlier{' '}
                {filteredTimeline.length === 1 ? 'release' : 'releases'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
              <div className="relative flex-1 sm:flex-initial sm:w-64 min-w-[180px]">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filterQuery}
                  onChange={(e) => {
                    setFilterQuery(e.target.value);
                    setVisibleCount(INITIAL_TIMELINE_VISIBLE);
                  }}
                  placeholder="Filter by tag or title..."
                  aria-label="Filter earlier releases by tag or title"
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                />
                {filterQuery && (
                  <button
                    type="button"
                    onClick={() => setFilterQuery('')}
                    aria-label="Clear release filter"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {hasHistoricalPrereleases && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={hidePrereleases}
                    onChange={(e) => {
                      setHidePrereleases(e.target.checked);
                      setVisibleCount(INITIAL_TIMELINE_VISIBLE);
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                  />
                  <span>Stable only</span>
                </label>
              )}
            </div>
          </div>

          {visibleTimeline.length === 0 ? (
            <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center">
              <p className="text-sm font-medium text-[#111318] dark:text-slate-100">
                No matching releases in history
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Try clearing your version filter or including pre-releases.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilterQuery('');
                  setHidePrereleases(false);
                }}
                className="mt-3 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div>
              <ol className="list-none m-0 p-0">
                {visibleTimeline.map((rel, idx) => (
                  <TimelineReleaseItem
                    key={rel.id}
                    rel={rel}
                    previousTag={predecessorMap.get(rel.id)}
                    owner={owner}
                    repo={repo}
                    defaultBranch={defaultBranch}
                    detectedOS={detectedOS}
                    isLast={idx === visibleTimeline.length - 1}
                  />
                ))}
              </ol>

              {remainingCount > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + TIMELINE_PAGE_SIZE)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-xs font-semibold text-[#111318] dark:text-slate-100 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] transition-colors cursor-pointer tabular-nums"
                  >
                    Load {Math.min(TIMELINE_PAGE_SIZE, remainingCount)} more releases (
                    {remainingCount} remaining)
                  </button>
                  {remainingCount > TIMELINE_PAGE_SIZE && (
                    <button
                      type="button"
                      onClick={() => setVisibleCount(filteredTimeline.length)}
                      className="px-3 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors cursor-pointer tabular-nums"
                    >
                      Show all {filteredTimeline.length}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
});

export default ReleasesTab;
