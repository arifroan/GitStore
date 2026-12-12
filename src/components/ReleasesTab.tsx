import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  GitCompareArrows,
  Link2,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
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
import {
  buildReleaseInstallGuide,
  detectUserOS,
  OS_LABELS,
  type DetectedOS,
} from '../lib/installSuggestions';
import {
  buildGitHubCompareUrl,
  buildPredecessorTagMap,
  extractReleaseSummaryPreview,
  getDefaultReleasePlatformFilter,
  getTagSourceTarUrl,
  getTagSourceZipUrl,
  prepareReleaseAssets,
  RELEASE_PLATFORM_SHORT_LABELS,
  resolveDirectReleaseDownload,
  summarizeReleaseTelemetry,
  sumReleaseDownloads,
  type PreparedReleaseAsset,
  type ReleasePlatformFilter,
} from '../lib/releaseHelpers';
import SafeMarkdown from './SafeMarkdown';
import SpringVersionBadge from './SpringVersionBadge';

interface ReleasesTabProps {
  owner: string;
  repo: string;
  defaultBranch: string;
  releases: GitHubRelease[];
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  primaryLanguage?: string | null;
  languages?: Record<string, number>;
  topics?: string[];
  category?: string;
  platforms?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
}

const INITIAL_TIMELINE_VISIBLE = 8;
const TIMELINE_PAGE_SIZE = 10;
const INITIAL_VISIBLE_ASSETS = 10;
const SPOTLIGHT_NOTES_LIMIT = 2200;

const TIMELINE_HOVER_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 28,
  mass: 0.7,
};

const TIMELINE_ENTRANCE_EASE = [0.16, 1, 0.3, 1] as const;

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
  owner?: string;
  repo?: string;
  tagName?: string;
  compact?: boolean;
  selectedInstallAssetId?: number | null;
  onSelectInstallAsset?: (assetId: number) => void;
}

const ReleaseArtifactsPanel = memo(function ReleaseArtifactsPanel({
  assets,
  detectedOS,
  owner,
  repo,
  tagName,
  compact = false,
  selectedInstallAssetId = null,
  onSelectInstallAsset,
}: ReleaseArtifactsPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const { prepared, platformCounts, availablePlatforms } = useMemo(
    () => prepareReleaseAssets(assets),
    [assets]
  );

  const [selectedPlatform, setSelectedPlatform] = useState<ReleasePlatformFilter>(() =>
    getDefaultReleasePlatformFilter(platformCounts, detectedOS)
  );
  const [showAllAssets, setShowAllAssets] = useState(false);
  const [copiedAssetId, setCopiedAssetId] = useState<number | null>(null);
  const [copiedChecksumAssetId, setCopiedChecksumAssetId] = useState<number | null>(null);
  const [copiedSourceKind, setCopiedSourceKind] = useState<'zip' | 'tar' | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const checksumTimerRef = useRef<number | null>(null);
  const sourceCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (checksumTimerRef.current !== null) {
        window.clearTimeout(checksumTimerRef.current);
      }
      if (sourceCopyTimerRef.current !== null) {
        window.clearTimeout(sourceCopyTimerRef.current);
      }
    };
  }, []);

  const tagSourceZipUrl = useMemo(
    () => (owner && repo && tagName ? getTagSourceZipUrl(owner, repo, tagName) : null),
    [owner, repo, tagName]
  );
  const tagSourceTarUrl = useMemo(
    () => (owner && repo && tagName ? getTagSourceTarUrl(owner, repo, tagName) : null),
    [owner, repo, tagName]
  );
  const safeTagFile = useMemo(
    () => (tagName ? tagName.replace(/[^A-Za-z0-9._-]+/g, '-') : 'source'),
    [tagName]
  );

  const handleCopySourceUrl = useCallback(async (kind: 'zip' | 'tar', url: string) => {
    const ok = await copyUrlWithFallback(url);
    if (ok) {
      setCopiedSourceKind(kind);
      if (sourceCopyTimerRef.current !== null) {
        window.clearTimeout(sourceCopyTimerRef.current);
      }
      sourceCopyTimerRef.current = window.setTimeout(() => {
        setCopiedSourceKind(null);
        sourceCopyTimerRef.current = null;
      }, 2000);
    }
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

  const handleCopyChecksum = useCallback(async (asset: PreparedReleaseAsset) => {
    if (!asset.checksum) return;
    const ok = await copyUrlWithFallback(asset.checksum);
    if (ok) {
      setCopiedChecksumAssetId(asset.id);
      if (checksumTimerRef.current !== null) {
        window.clearTimeout(checksumTimerRef.current);
      }
      checksumTimerRef.current = window.setTimeout(() => {
        setCopiedChecksumAssetId(null);
        checksumTimerRef.current = null;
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
          <AnimatePresence mode="wait" initial={false}>
            <motion.tbody
              key={activePlatform}
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
              transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.14 }}
              className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm"
            >
              {visibleAssets.map((asset, rowIdx) => {
                const isCopied = copiedAssetId === asset.id;
                const isChecksumCopied = copiedChecksumAssetId === asset.id;
                return (
                  <motion.tr
                    key={asset.id}
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : {
                            duration: 0.2,
                            delay: Math.min(rowIdx * 0.025, 0.2),
                            ease: [0.21, 0.47, 0.32, 0.98],
                          }
                    }
                    className="hover:bg-[#F8F9FB]/80 dark:hover:bg-[#171D2B]/70 transition-colors"
                  >
                  <td
                    className={`py-2.5 ${
                      compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'
                    } font-mono text-xs text-[#111318] dark:text-slate-100 max-w-[230px] sm:max-w-[280px] truncate`}
                    title={asset.dlUrl ? `Direct download: ${asset.name}` : asset.name}
                  >
                    {asset.dlUrl ? (
                      <a
                        href={asset.dlUrl}
                        download={asset.name}
                        rel="noopener noreferrer"
                        className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                      >
                        {asset.name}
                      </a>
                    ) : (
                      asset.name
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {RELEASE_PLATFORM_SHORT_LABELS[asset.platform]}
                  </td>
                  <td className="py-2.5 px-3 text-xs font-mono text-slate-600 dark:text-slate-400 text-right tabular-nums whitespace-nowrap">
                    <div>{asset.sizeLabel}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-sans font-normal">
                      {asset.downloadTimeLabel}
                    </div>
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
                      <div className="inline-flex items-center justify-end gap-1.5 sm:gap-2">
                        {onSelectInstallAsset &&
                          !/\.(sha256|sha512|md5|sig|asc|blockmap|sbom)$/i.test(asset.name) && (
                            <button
                              type="button"
                              onClick={() => onSelectInstallAsset(asset.id)}
                              aria-pressed={selectedInstallAssetId === asset.id}
                              aria-label={`Use ${asset.name} in release installer`}
                              title="Load direct download & terminal install steps for this artifact"
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                                selectedInstallAssetId === asset.id
                                  ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                              }`}
                            >
                              <Terminal className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{selectedInstallAssetId === asset.id ? 'Active' : 'Install'}</span>
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => void handleCopyChecksum(asset)}
                          aria-label={`Copy SHA-256 checksum for ${asset.name}`}
                          title={`Copy SHA-256: ${asset.checksum}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                            isChecksumCopied
                              ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                          }`}
                        >
                          {isChecksumCopied ? (
                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{isChecksumCopied ? 'Hash Copied' : 'SHA-256'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyAssetUrl(asset)}
                          aria-label={`Copy direct download link for ${asset.name}`}
                          title={`Copy direct link: ${asset.dlUrl}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                            isCopied
                              ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                          }`}
                        >
                          {isCopied ? (
                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{isCopied ? 'Copied' : 'Direct Link'}</span>
                        </button>
                        <a
                          href={asset.dlUrl}
                          download={asset.name}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Download</span>
                        </a>
                      </div>
                    )}
                  </td>
                  </motion.tr>
                );
              })}
            </motion.tbody>
          </AnimatePresence>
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

      {(tagSourceZipUrl || tagSourceTarUrl) && (
        <div
          className={`${
            compact ? 'px-4 sm:px-5' : 'px-5 sm:px-6'
          } py-2.5 border-t border-slate-100 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0D1119] flex flex-wrap items-center justify-between gap-2 text-xs`}
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            <FileArchive className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
            <span>Tagged source archives ({tagName})</span>
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {tagSourceZipUrl && (
              <span className="inline-flex items-center gap-1.5">
                <a
                  href={tagSourceZipUrl}
                  download={`${repo || 'source'}-${safeTagFile}.zip`}
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#111318] dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Source (.zip)</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopySourceUrl('zip', tagSourceZipUrl)}
                  aria-label={`Copy direct source ZIP URL for ${tagName}`}
                  title={`Copy direct link: ${tagSourceZipUrl}`}
                  className="text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  {copiedSourceKind === 'zip' ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-3 h-3" aria-hidden="true" />
                  )}
                </button>
              </span>
            )}
            {tagSourceZipUrl && tagSourceTarUrl && (
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
            )}
            {tagSourceTarUrl && (
              <span className="inline-flex items-center gap-1.5">
                <a
                  href={tagSourceTarUrl}
                  download={`${repo || 'source'}-${safeTagFile}.tar.gz`}
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#111318] dark:text-slate-200 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap"
                >
                  <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Source (.tar.gz)</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopySourceUrl('tar', tagSourceTarUrl)}
                  aria-label={`Copy direct source TAR.GZ URL for ${tagName}`}
                  title={`Copy direct link: ${tagSourceTarUrl}`}
                  className="text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
                >
                  {copiedSourceKind === 'tar' ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-3 h-3" aria-hidden="true" />
                  )}
                </button>
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

interface ReleaseVersionDropdownProps {
  releases: GitHubRelease[];
  currentReleaseId: number;
  onSelectRelease: (releaseId: number) => void;
  onResetToLatest?: () => void;
  isLatest: boolean;
}

const ReleaseVersionDropdown = memo(function ReleaseVersionDropdown({
  releases,
  currentReleaseId,
  onSelectRelease,
  onResetToLatest,
  isLatest,
}: ReleaseVersionDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isBadgeScaling, setIsBadgeScaling] = useState(false);
  const badgeTimerRef = useRef<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  const activeRelease = releases.find((r) => r.id === currentReleaseId);

  const handleToggleDropdown = () => {
    if (!prefersReducedMotion) {
      if (badgeTimerRef.current !== null) {
        window.clearTimeout(badgeTimerRef.current);
      }
      setIsBadgeScaling(true);
      badgeTimerRef.current = window.setTimeout(() => {
        setIsBadgeScaling(false);
        badgeTimerRef.current = null;
      }, 130);
    }
    setIsOpen((prev) => !prev);
  };

  return (
    <div className="relative inline-block text-left" ref={dropdownRef}>
      <motion.button
        type="button"
        onClick={handleToggleDropdown}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label="Switch release version"
        animate={
          prefersReducedMotion
            ? { scale: 1 }
            : isBadgeScaling
              ? { scale: 1.09 }
              : isOpen
                ? { scale: 1.03 }
                : { scale: 1 }
        }
        whileHover={prefersReducedMotion ? undefined : { scale: 1.04 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.91 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 500, damping: 18, mass: 0.55 }
        }
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#1D4ED8]/30 dark:border-[#60A5FA]/35 bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-xs font-semibold text-[#1D4ED8] dark:text-[#60A5FA] hover:bg-[#1D4ED8]/18 dark:hover:bg-[#60A5FA]/22 transition-colors cursor-pointer tabular-nums shadow-2xs origin-center will-change-transform"
      >
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span className="font-mono">{activeRelease?.tag_name || 'Select version'}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4, scale: 0.97 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 480, damping: 32, mass: 0.8 }
            }
            className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 sm:w-80 rounded-xl bg-white dark:bg-[#161C28] border border-slate-200 dark:border-slate-700/90 shadow-2xl overflow-hidden z-50 py-1.5"
            role="listbox"
          >
            <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center justify-between">
              <span>Switch Release Version</span>
              <span className="tabular-nums font-semibold">{releases.length} available</span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 refined-scrollbar">
              {releases.map((rel) => {
                const isSelected = rel.id === currentReleaseId;
                return (
                  <button
                    key={rel.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelectRelease(rel.id);
                      setIsOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#111318] dark:text-slate-100 font-semibold'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1E2637] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {rel.tag_name}
                        </span>
                        {rel.prerelease ? (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-medium">
                            Pre-release
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-medium">
                            Stable
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {rel.name && rel.name.trim() !== rel.tag_name.trim()
                          ? rel.name
                          : formatShortDate(rel.published_at)}
                      </div>
                    </div>

                    {isSelected && (
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {!isLatest && onResetToLatest && (
              <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-[#121622]/80">
                <button
                  type="button"
                  onClick={() => {
                    onResetToLatest();
                    setIsOpen(false);
                  }}
                  className="w-full text-center text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
                >
                  Return to Latest Release
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

interface ReleaseInstallPanelProps {
  owner: string;
  repo: string;
  tagName: string;
  assets?: GitHubRelease['assets'];
  detectedOS: DetectedOS;
  selectedAssetId?: number | null;
  onClearSelectedAsset?: () => void;
  primaryLanguage?: string | null;
  languages?: Record<string, number>;
  topics?: string[];
  category?: string;
  platforms?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
  compact?: boolean;
}

const ReleaseInstallPanel = memo(function ReleaseInstallPanel({
  owner,
  repo,
  tagName,
  assets = [],
  detectedOS,
  selectedAssetId = null,
  onClearSelectedAsset,
  primaryLanguage,
  languages,
  topics,
  category,
  platforms,
  readme,
  installHint,
  compact = false,
}: ReleaseInstallPanelProps) {
  const prefersReducedMotion = useReducedMotion();
  const [targetOS, setTargetOS] = useState<DetectedOS>(detectedOS);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedVerify, setCopiedVerify] = useState(false);
  const [stepsExpanded, setStepsExpanded] = useState(!compact);
  const copyTimerRef = useRef<number | null>(null);
  const verifyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (verifyTimerRef.current !== null) window.clearTimeout(verifyTimerRef.current);
    };
  }, []);

  const selectedAsset = useMemo(
    () => (selectedAssetId ? assets.find((a) => a.id === selectedAssetId) ?? null : null),
    [assets, selectedAssetId]
  );

  const guide = useMemo(
    () =>
      buildReleaseInstallGuide({
        owner,
        repo,
        tagName,
        os: targetOS,
        assets,
        selectedAsset,
        primaryLanguage,
        languages,
        topics,
        category,
        platforms,
        readme,
        installHint,
      }),
    [
      owner,
      repo,
      tagName,
      targetOS,
      assets,
      selectedAsset,
      primaryLanguage,
      languages,
      topics,
      category,
      platforms,
      readme,
      installHint,
    ]
  );

  const activeOption = useMemo(() => {
    if (selectedOptionId) {
      const found = guide.options.find((o) => o.id === selectedOptionId);
      if (found) return found;
    }
    return guide.options[0];
  }, [guide.options, selectedOptionId]);

  const handleCopyCommand = useCallback(async () => {
    if (!activeOption) return;
    const ok = await copyUrlWithFallback(activeOption.command);
    if (ok) {
      setCopiedCmd(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCmd(false);
        copyTimerRef.current = null;
      }, 2000);
    }
  }, [activeOption]);

  const handleCopyVerify = useCallback(async () => {
    if (!guide.artifactGuide) return;
    const ok = await copyUrlWithFallback(guide.artifactGuide.verifyCommand);
    if (ok) {
      setCopiedVerify(true);
      if (verifyTimerRef.current !== null) window.clearTimeout(verifyTimerRef.current);
      verifyTimerRef.current = window.setTimeout(() => {
        setCopiedVerify(false);
        verifyTimerRef.current = null;
      }, 2000);
    }
  }, [guide.artifactGuide]);

  if (!activeOption) return null;

  return (
    <div
      className={`${
        compact ? 'px-4 sm:px-5 py-3.5' : 'px-5 sm:px-6 py-4'
      } border-b border-slate-200/80 dark:border-slate-800/80 bg-[#FAFBFD] dark:bg-[#0D1119]`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111318] dark:text-slate-100 whitespace-nowrap">
            <Terminal className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" aria-hidden="true" />
            <span>Install {tagName}</span>
          </span>
          {guide.artifactGuide && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
              · {guide.artifactGuide.formatLabel}
            </span>
          )}
          {selectedAsset && onClearSelectedAsset && (
            <button
              type="button"
              onClick={onClearSelectedAsset}
              className="text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Reset artifact
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Target operating system for release install"
          className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/60 dark:bg-[#161C29] border border-slate-200/80 dark:border-slate-800"
        >
          {(['macos', 'windows', 'linux'] as DetectedOS[]).map((osKey) => {
            const active = targetOS === osKey;
            return (
              <button
                key={osKey}
                type="button"
                onClick={() => {
                  setTargetOS(osKey);
                  setSelectedOptionId('');
                  setCopiedCmd(false);
                  if (selectedAsset && onClearSelectedAsset) {
                    onClearSelectedAsset();
                  }
                }}
                aria-pressed={active}
                className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#232C3F] text-[#111318] dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                }`}
              >
                {OS_LABELS[osKey]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Method Selector Tabs */}
      <div
        role="tablist"
        aria-label={`Installation methods for ${tagName}`}
        className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs"
      >
        {guide.options.map((opt) => {
          const isSelected = activeOption.id === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setSelectedOptionId(opt.id);
                setCopiedCmd(false);
              }}
              className={`pb-0.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                isSelected
                  ? 'border-[#1D4ED8] dark:border-[#60A5FA] text-[#1D4ED8] dark:text-[#60A5FA] font-medium'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Copyable Terminal Command Bar */}
      <div className="mt-2.5 flex items-stretch gap-2">
        <div className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] px-3 py-2 flex items-center gap-2">
          <span
            aria-hidden="true"
            className="font-mono text-[11px] text-slate-400 dark:text-slate-500 select-none shrink-0"
          >
            {activeOption.shellPrompt}
          </span>
          <code
            title={activeOption.command}
            className="block w-full font-mono text-xs text-[#111318] dark:text-slate-100 truncate select-all"
          >
            {activeOption.command}
          </code>
        </div>
        <button
          type="button"
          onClick={() => void handleCopyCommand()}
          aria-label={`Copy command: ${activeOption.command}`}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            copiedCmd
              ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-[#0B0E14]'
              : 'bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white'
          }`}
        >
          {copiedCmd ? (
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{copiedCmd ? 'Copied!' : 'Copy'}</span>
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="truncate">{activeOption.note}</span>
        {guide.artifactGuide && (
          <button
            type="button"
            onClick={() => setStepsExpanded((prev) => !prev)}
            aria-expanded={stepsExpanded}
            className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{stepsExpanded ? 'Hide installing steps' : 'Installing & verify steps'}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-150 ${
                stepsExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {stepsExpanded && guide.artifactGuide && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16 }}
            className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80 space-y-2.5"
          >
            <ol className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {guide.artifactGuide.steps.map((step, idx) => (
                <li key={step} className="flex items-baseline gap-2">
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                    0{idx + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Verify SHA-256:
                </span>
                <code
                  title={guide.artifactGuide.verifyCommand}
                  className="font-mono text-[11px] text-[#111318] dark:text-slate-200 truncate select-all"
                >
                  {guide.artifactGuide.verifyCommand}
                </code>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyVerify()}
                aria-label={`Copy SHA-256 verification command: ${guide.artifactGuide.verifyCommand}`}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  copiedVerify
                    ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                }`}
              >
                {copiedVerify ? (
                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
                <span>{copiedVerify ? 'Copied' : 'Copy verify'}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

interface ReleaseDirectDownloadBarProps {
  release: GitHubRelease;
  owner: string;
  repo: string;
  detectedOS: DetectedOS;
  selectedAssetId?: number | null;
  onClearSelectedAsset?: () => void;
}

const ReleaseDirectDownloadBar = memo(function ReleaseDirectDownloadBar({
  release,
  owner,
  repo,
  detectedOS,
  selectedAssetId = null,
  onClearSelectedAsset,
}: ReleaseDirectDownloadBarProps) {
  const [copiedKey, setCopiedKey] = useState<'primary' | 'zip' | 'tar' | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const direct = useMemo(
    () =>
      resolveDirectReleaseDownload({
        release,
        owner,
        repo,
        os: detectedOS,
        selectedAssetId,
      }),
    [release, owner, repo, detectedOS, selectedAssetId]
  );

  const handleCopyLink = useCallback(async (key: 'primary' | 'zip' | 'tar', url: string) => {
    const ok = await copyUrlWithFallback(url);
    if (ok) {
      setCopiedKey(key);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
        copyTimerRef.current = null;
      }, 2000);
    }
  }, []);

  if (!direct) return null;

  const isCustomSelected = Boolean(selectedAssetId && direct.assetId === selectedAssetId);

  return (
    <div
      role="region"
      aria-label={`Direct download for ${release.tag_name}`}
      className="px-5 sm:px-6 py-4 border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#121620]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span className="font-sans font-semibold text-[#111318] dark:text-slate-100">
              Direct Download
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span>
              {isCustomSelected
                ? `Selected (${direct.platformLabel})`
                : direct.isBinary
                  ? direct.isOsMatch
                    ? `Recommended for ${OS_LABELS[detectedOS]}`
                    : direct.platformLabel
                  : `Source archive (${release.tag_name})`}
            </span>
            {direct.sizeLabel && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span>{direct.sizeLabel}</span>
              </>
            )}
            {direct.downloadTimeLabel && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span>{direct.downloadTimeLabel}</span>
              </>
            )}
            {isCustomSelected && onClearSelectedAsset && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={onClearSelectedAsset}
                  className="font-sans font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline underline-offset-2 cursor-pointer"
                >
                  Reset
                </button>
              </>
            )}
          </div>

          <a
            href={direct.url}
            download={direct.filename}
            rel="noopener noreferrer"
            title={`Direct download ${direct.filename}`}
            className="mt-0.5 block font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate transition-colors"
          >
            {direct.filename}
          </a>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href={direct.url}
            download={direct.filename}
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {direct.isBinary
                ? direct.sizeLabel
                  ? `Direct Download (${direct.sizeLabel})`
                  : 'Direct Download'
                : 'Download Source ZIP'}
            </span>
          </a>

          <button
            type="button"
            onClick={() => void handleCopyLink('primary', direct.url)}
            aria-label={`Copy direct download link for ${direct.filename}`}
            title={`Copy direct download URL: ${direct.url}`}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
              copiedKey === 'primary'
                ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                : 'border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
            }`}
          >
            {copiedKey === 'primary' ? (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{copiedKey === 'primary' ? 'Link Copied' : 'Copy Link'}</span>
          </button>
        </div>
      </div>

      {/* Direct URL preview + tagged source archive shortcuts */}
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex-1 min-w-0 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-1.5 flex items-center gap-2">
          <Link2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
          <a
            href={direct.url}
            download={direct.filename}
            rel="noopener noreferrer"
            title={direct.url}
            className="font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate flex-1 min-w-0 transition-colors"
          >
            {direct.url}
          </a>
        </div>

        {(direct.sourceZipUrl || direct.sourceTarUrl) && (
          <div className="flex items-center gap-2.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
            {direct.isBinary && direct.sourceZipUrl && (
              <span className="inline-flex items-center gap-1">
                <a
                  href={direct.sourceZipUrl}
                  download={direct.sourceZipFilename}
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                >
                  Source .zip
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyLink('zip', direct.sourceZipUrl!)}
                  aria-label={`Copy direct source ZIP link for ${release.tag_name}`}
                  title="Copy source .zip direct link"
                  className="text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  {copiedKey === 'zip' ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                </button>
              </span>
            )}
            {direct.isBinary && direct.sourceZipUrl && direct.sourceTarUrl && (
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
            )}
            {direct.sourceTarUrl && (
              <span className="inline-flex items-center gap-1">
                <a
                  href={direct.sourceTarUrl}
                  download={direct.sourceTarFilename}
                  rel="noopener noreferrer"
                  className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                >
                  Source .tar.gz
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyLink('tar', direct.sourceTarUrl!)}
                  aria-label={`Copy direct source TAR.GZ link for ${release.tag_name}`}
                  title="Copy source .tar.gz direct link"
                  className="text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] cursor-pointer"
                >
                  {copiedKey === 'tar' ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3 h-3" aria-hidden="true" />
                  )}
                </button>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

interface LatestReleaseSpotlightProps {
  release: GitHubRelease;
  releases: GitHubRelease[];
  previousTag?: string;
  owner: string;
  repo: string;
  defaultBranch: string;
  detectedOS: DetectedOS;
  isLatest: boolean;
  onSelectRelease: (releaseId: number) => void;
  onResetToLatest?: () => void;
  primaryLanguage?: string | null;
  languages?: Record<string, number>;
  topics?: string[];
  category?: string;
  platforms?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
}

const LatestReleaseSpotlight = memo(function LatestReleaseSpotlight({
  release,
  releases,
  previousTag,
  owner,
  repo,
  defaultBranch,
  detectedOS,
  isLatest,
  onSelectRelease,
  onResetToLatest,
  primaryLanguage,
  languages,
  topics,
  category,
  platforms,
  readme,
  installHint,
}: LatestReleaseSpotlightProps) {
  const [notesExpandedForId, setNotesExpandedForId] = useState<number | null>(null);
  const [installAssetSelection, setInstallAssetSelection] = useState<{
    releaseId: number;
    assetId: number;
  } | null>(null);
  const notesExpanded = notesExpandedForId === release.id;
  const selectedInstallAssetId =
    installAssetSelection && installAssetSelection.releaseId === release.id
      ? installAssetSelection.assetId
      : null;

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
      aria-label={isLatest ? 'Latest release spotlight' : 'Selected release spotlight'}
      className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Spotlight Header */}
      <div className="px-5 sm:px-6 py-5 border-b border-slate-200/80 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs font-mono tabular-nums">
            <span
              className={
                release.prerelease
                  ? 'font-semibold text-amber-700 dark:text-amber-400'
                  : isLatest
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-semibold text-[#1D4ED8] dark:text-[#60A5FA]'
              }
            >
              {isLatest
                ? release.prerelease
                  ? 'Latest pre-release'
                  : 'Latest stable'
                : release.prerelease
                  ? 'Selected pre-release'
                  : 'Selected release'}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <ReleaseVersionDropdown
              releases={releases}
              currentReleaseId={release.id}
              onSelectRelease={onSelectRelease}
              onResetToLatest={onResetToLatest}
              isLatest={isLatest}
            />
            {!isLatest && onResetToLatest && (
              <button
                type="button"
                onClick={onResetToLatest}
                className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] underline underline-offset-2 cursor-pointer"
              >
                Back to latest
              </button>
            )}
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

      {/* Primary Direct Download Bar */}
      <ReleaseDirectDownloadBar
        release={release}
        owner={owner}
        repo={repo}
        detectedOS={detectedOS}
        selectedAssetId={selectedInstallAssetId}
        onClearSelectedAsset={() => setInstallAssetSelection(null)}
      />

      {/* Release-Specific Installation & Verification */}
      <ReleaseInstallPanel
        key={`install-${release.id}`}
        owner={owner}
        repo={repo}
        tagName={release.tag_name}
        assets={release.assets}
        detectedOS={detectedOS}
        selectedAssetId={selectedInstallAssetId}
        onClearSelectedAsset={() => setInstallAssetSelection(null)}
        primaryLanguage={primaryLanguage}
        languages={languages}
        topics={topics}
        category={category}
        platforms={platforms}
        readme={readme}
        installHint={installHint}
      />

      {/* OS-Filtered Artifacts */}
      {(release.assets?.length ?? 0) > 0 && (
        <ReleaseArtifactsPanel
          key={release.id}
          assets={release.assets}
          detectedOS={detectedOS}
          owner={owner}
          repo={repo}
          tagName={release.tag_name}
          selectedInstallAssetId={selectedInstallAssetId}
          onSelectInstallAsset={(assetId) =>
            setInstallAssetSelection({ releaseId: release.id, assetId })
          }
        />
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
              onClick={() =>
                setNotesExpandedForId((prev) => (prev === release.id ? null : release.id))
              }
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
  index: number;
  animateOnFilter?: boolean;
  onSelectRelease: (releaseId: number) => void;
  primaryLanguage?: string | null;
  languages?: Record<string, number>;
  topics?: string[];
  category?: string;
  platforms?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
}

const TimelineReleaseItem = memo(function TimelineReleaseItem({
  rel,
  previousTag,
  owner,
  repo,
  defaultBranch,
  detectedOS,
  isLast,
  index,
  animateOnFilter = false,
  onSelectRelease,
  primaryLanguage,
  languages,
  topics,
  category,
  platforms,
  readme,
  installHint,
}: TimelineReleaseItemProps) {
  const prefersReducedMotion = useReducedMotion();
  const [expandedPanel, setExpandedPanel] = useState<'none' | 'notes' | 'artifacts' | 'install'>('none');
  const [selectedInstallAssetId, setSelectedInstallAssetId] = useState<number | null>(null);
  const [copiedDirectLink, setCopiedDirectLink] = useState(false);
  const [isCardHovered, setIsCardHovered] = useState(false);
  const directCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (directCopyTimerRef.current !== null) {
        window.clearTimeout(directCopyTimerRef.current);
      }
    };
  }, []);

  const safeReleaseUrl = useMemo(() => toSafeExternalUrl(rel.html_url), [rel.html_url]);
  const compareUrl = useMemo(
    () => (previousTag ? buildGitHubCompareUrl(owner, repo, previousTag, rel.tag_name) : null),
    [owner, repo, previousTag, rel.tag_name]
  );
  const directDownload = useMemo(
    () =>
      resolveDirectReleaseDownload({
        release: rel,
        owner,
        repo,
        os: detectedOS,
      }),
    [rel, owner, repo, detectedOS]
  );
  const totalDownloads = useMemo(() => sumReleaseDownloads(rel), [rel]);
  const publishedRelative = useMemo(() => formatRelativeDate(rel.published_at), [rel.published_at]);
  const publishedDate = useMemo(() => formatShortDate(rel.published_at), [rel.published_at]);
  const summaryPreview = useMemo(() => extractReleaseSummaryPreview(rel.body), [rel.body]);

  const handleCopyDirectLink = useCallback(async () => {
    if (!directDownload) return;
    const ok = await copyUrlWithFallback(directDownload.url);
    if (ok) {
      setCopiedDirectLink(true);
      if (directCopyTimerRef.current !== null) {
        window.clearTimeout(directCopyTimerRef.current);
      }
      directCopyTimerRef.current = window.setTimeout(() => {
        setCopiedDirectLink(false);
        directCopyTimerRef.current = null;
      }, 2000);
    }
  }, [directDownload]);

  const hasNotes = Boolean(rel.body && rel.body.trim().length > 0);
  const hasAssets = (rel.assets?.length ?? 0) > 0;
  const distinctTitle =
    rel.name && rel.name.trim() && rel.name.trim() !== rel.tag_name.trim()
      ? rel.name.trim()
      : null;

  const togglePanel = (panel: 'notes' | 'artifacts' | 'install') => {
    setExpandedPanel((curr) => (curr === panel ? 'none' : panel));
  };

  const staggerSlot =
    index < INITIAL_TIMELINE_VISIBLE
      ? index
      : (index - INITIAL_TIMELINE_VISIBLE) % TIMELINE_PAGE_SIZE;

  const cardTransition = prefersReducedMotion
    ? { duration: 0 }
    : {
        duration: 0.4,
        delay: Math.min(staggerSlot * 0.055, 0.42),
        ease: TIMELINE_ENTRANCE_EASE,
      };

  const isDrawerOpen = expandedPanel !== 'none';

  return (
    <motion.li
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.98 }}
      animate={
        animateOnFilter
          ? prefersReducedMotion
            ? { opacity: 1 }
            : { opacity: 1, y: 0, scale: 1 }
          : undefined
      }
      whileInView={
        animateOnFilter
          ? undefined
          : prefersReducedMotion
            ? { opacity: 1 }
            : { opacity: 1, y: 0, scale: 1 }
      }
      exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.985 }}
      viewport={animateOnFilter ? undefined : { once: true, margin: '-24px' }}
      transition={cardTransition}
      className="relative pl-6 sm:pl-7 pb-5 last:pb-0"
    >
      {/* Timeline rail connector */}
      {!isLast && (
        <span
          aria-hidden="true"
          className="absolute left-[7px] top-5 bottom-0 w-px bg-slate-200 dark:bg-slate-800"
        />
      )}
      {/* Timeline node synchronized with card hover */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={
          prefersReducedMotion
            ? { scale: 1 }
            : { scale: isCardHovered ? 1.2 : 1 }
        }
        transition={prefersReducedMotion ? { duration: 0 } : TIMELINE_HOVER_SPRING}
        className={`absolute left-0 top-4 w-[15px] h-[15px] rounded-full border-2 bg-white dark:bg-[#0B0E14] transition-colors duration-200 will-change-transform ${
          rel.prerelease
            ? isCardHovered
              ? 'border-amber-500 dark:border-amber-400 shadow-[0_0_0_4px_rgba(245,158,11,0.14)]'
              : 'border-amber-500/80 dark:border-amber-400/80'
            : isCardHovered
              ? 'border-[#1D4ED8] dark:border-[#60A5FA] shadow-[0_0_0_4px_rgba(29,78,216,0.12)] dark:shadow-[0_0_0_4px_rgba(96,165,250,0.16)]'
              : 'border-slate-300 dark:border-slate-600'
        }`}
      />

      <motion.article
        onHoverStart={() => setIsCardHovered(true)}
        onHoverEnd={() => setIsCardHovered(false)}
        whileHover={
          prefersReducedMotion
            ? undefined
            : {
                y: isDrawerOpen ? -2 : -3.5,
                boxShadow:
                  '0 16px 32px -14px rgba(15, 23, 42, 0.16), 0 4px 14px -4px rgba(29, 78, 216, 0.14)',
              }
        }
        transition={prefersReducedMotion ? { duration: 0 } : TIMELINE_HOVER_SPRING}
        className={`group relative bg-white dark:bg-[#121620] rounded-xl border overflow-hidden transition-colors duration-200 will-change-transform ${
          isCardHovered
            ? rel.prerelease
              ? 'border-amber-400/70 dark:border-amber-400/50'
              : 'border-[#3B82F6]/45 dark:border-[#60A5FA]/50'
            : 'border-slate-200 dark:border-slate-800'
        }`}
      >
        {/* Subtle inset border glow on hover */}
        <motion.div
          aria-hidden="true"
          initial={false}
          animate={{ opacity: isCardHovered && !prefersReducedMotion ? 1 : 0 }}
          transition={prefersReducedMotion ? { duration: 0 } : TIMELINE_HOVER_SPRING}
          className={`pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ${
            rel.prerelease
              ? 'ring-amber-400/35 dark:ring-amber-400/30'
              : 'ring-[#3B82F6]/30 dark:ring-[#60A5FA]/35'
          }`}
        />
        <div className="px-4 sm:px-5 py-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums">
                <button
                  type="button"
                  onClick={() => onSelectRelease(rel.id)}
                  title={`Select ${rel.tag_name} in spotlight`}
                  className="font-semibold text-[#111318] dark:text-slate-100 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer underline-offset-2 hover:underline"
                >
                  {rel.tag_name}
                </button>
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

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
              {directDownload && (
                <>
                  <a
                    href={directDownload.url}
                    download={directDownload.filename}
                    rel="noopener noreferrer"
                    title={`Direct download: ${directDownload.filename}${
                      directDownload.sizeLabel ? ` (${directDownload.sizeLabel})` : ''
                    }`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#111318] hover:bg-[#1D4ED8] dark:bg-slate-100 dark:text-[#0B0E14] dark:hover:bg-[#3B82F6] dark:hover:text-white text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Download className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>
                      {directDownload.isBinary
                        ? directDownload.sizeLabel
                          ? `Download (${directDownload.sizeLabel})`
                          : 'Download'
                        : 'Download .zip'}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyDirectLink()}
                    aria-label={`Copy direct download link for ${directDownload.filename}`}
                    title={`Copy direct link: ${directDownload.url}`}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8] ${
                      copiedDirectLink
                        ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                        : 'border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#161C29] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
                    }`}
                  >
                    {copiedDirectLink ? (
                      <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span>{copiedDirectLink ? 'Copied' : 'Link'}</span>
                  </button>
                </>
              )}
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
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => togglePanel('install')}
                aria-expanded={expandedPanel === 'install'}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  expandedPanel === 'install'
                    ? 'bg-[#1D4ED8]/10 dark:bg-[#60A5FA]/15 text-[#1D4ED8] dark:text-[#60A5FA]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Install</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    expandedPanel === 'install' ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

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

            {!hasAssets && directDownload && (directDownload.sourceZipUrl || directDownload.sourceTarUrl) && (
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {directDownload.sourceZipUrl && (
                  <a
                    href={directDownload.sourceZipUrl}
                    download={directDownload.sourceZipFilename}
                    rel="noopener noreferrer"
                    className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                  >
                    Source .zip
                  </a>
                )}
                {directDownload.sourceZipUrl && directDownload.sourceTarUrl && (
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                    ·
                  </span>
                )}
                {directDownload.sourceTarUrl && (
                  <a
                    href={directDownload.sourceTarUrl}
                    download={directDownload.sourceTarFilename}
                    rel="noopener noreferrer"
                    className="hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] hover:underline underline-offset-2 transition-colors"
                  >
                    Source .tar.gz
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* On-Demand Install Drawer */}
        {expandedPanel === 'install' && (
          <div className="border-t border-slate-200/80 dark:border-slate-800/80">
            <ReleaseInstallPanel
              owner={owner}
              repo={repo}
              tagName={rel.tag_name}
              assets={rel.assets}
              detectedOS={detectedOS}
              selectedAssetId={selectedInstallAssetId}
              onClearSelectedAsset={() => setSelectedInstallAssetId(null)}
              primaryLanguage={primaryLanguage}
              languages={languages}
              topics={topics}
              category={category}
              platforms={platforms}
              readme={readme}
              installHint={installHint}
              compact
            />
          </div>
        )}

        {/* On-Demand Artifacts Drawer */}
        {expandedPanel === 'artifacts' && hasAssets && (
          <div className="border-t border-slate-200/80 dark:border-slate-800/80">
            <ReleaseArtifactsPanel
              assets={rel.assets}
              detectedOS={detectedOS}
              owner={owner}
              repo={repo}
              tagName={rel.tag_name}
              compact
              selectedInstallAssetId={selectedInstallAssetId}
              onSelectInstallAsset={(assetId) => {
                setSelectedInstallAssetId(assetId);
                setExpandedPanel('install');
              }}
            />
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
      </motion.article>
    </motion.li>
  );
});

interface SourceBranchReleaseCardProps {
  owner: string;
  repo: string;
  defaultBranch: string;
  detectedOS: DetectedOS;
  primaryLanguage?: string | null;
  languages?: Record<string, number>;
  topics?: string[];
  category?: string;
  platforms?: string[];
  readme?: string;
  installHint?: { label: string; command: string };
}

const SourceBranchReleaseCard = memo(function SourceBranchReleaseCard({
  owner,
  repo,
  defaultBranch,
  detectedOS,
  primaryLanguage,
  languages,
  topics,
  category,
  platforms,
  readme,
  installHint,
}: SourceBranchReleaseCardProps) {
  const [copiedArchive, setCopiedArchive] = useState<'zip' | 'tar' | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const zipUrl = useMemo(() => getSourceZipUrl(owner, repo, defaultBranch), [owner, repo, defaultBranch]);
  const tarUrl = useMemo(() => getSourceTarUrl(owner, repo, defaultBranch), [owner, repo, defaultBranch]);
  const safeBranchFile = useMemo(
    () => defaultBranch.replace(/[^A-Za-z0-9._-]+/g, '-'),
    [defaultBranch]
  );

  const handleCopy = useCallback(async (kind: 'zip' | 'tar', url: string) => {
    const ok = await copyUrlWithFallback(url);
    if (ok) {
      setCopiedArchive(kind);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedArchive(null);
        copyTimerRef.current = null;
      }, 2000);
    }
  }, []);

  return (
    <div className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="p-6 sm:p-8">
        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          Direct Source Distribution · Branch {defaultBranch}
        </div>
        <h2 className="mt-1 font-display text-lg font-semibold text-[#111318] dark:text-slate-100">
          No tagged binary releases found
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
          This repository distributes software directly from its source branch ({defaultBranch}). Download the direct source archive or install via terminal below.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <a
            href={zipUrl}
            download={`${repo}-${safeBranchFile}.zip`}
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Direct Download (.zip)</span>
          </a>
          <a
            href={tarUrl}
            download={`${repo}-${safeBranchFile}.tar.gz`}
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-slate-700 dark:text-slate-200 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Source (.tar.gz)</span>
          </a>
          <button
            type="button"
            onClick={() => void handleCopy('zip', zipUrl)}
            aria-label={`Copy direct source ZIP link: ${zipUrl}`}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              copiedArchive === 'zip'
                ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-[#0B0E14]'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C29] text-slate-600 dark:text-slate-300 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:hover:border-[#60A5FA] dark:hover:text-[#60A5FA]'
            }`}
          >
            {copiedArchive === 'zip' ? (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{copiedArchive === 'zip' ? 'Link Copied' : 'Copy Direct Link'}</span>
          </button>
        </div>

        <div className="mt-3 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-3 py-1.5 flex items-center gap-2">
          <Link2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
          <a
            href={zipUrl}
            download={`${repo}-${safeBranchFile}.zip`}
            rel="noopener noreferrer"
            title={zipUrl}
            className="font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] truncate flex-1 min-w-0 transition-colors"
          >
            {zipUrl}
          </a>
        </div>
      </div>

      <div className="border-t border-slate-200/80 dark:border-slate-800/80">
        <ReleaseInstallPanel
          owner={owner}
          repo={repo}
          tagName={defaultBranch}
          assets={[]}
          detectedOS={detectedOS}
          primaryLanguage={primaryLanguage}
          languages={languages}
          topics={topics}
          category={category}
          platforms={platforms}
          readme={readme}
          installHint={installHint}
          compact
        />
      </div>
    </div>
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
  primaryLanguage,
  languages,
  topics,
  category,
  platforms,
  readme,
  installHint,
}: ReleasesTabProps) {
  const prefersReducedMotion = useReducedMotion();
  const detectedOS = useMemo<DetectedOS>(() => detectUserOS(), []);
  const [visibleCount, setVisibleCount] = useState(INITIAL_TIMELINE_VISIBLE);
  const [filterQuery, setFilterQuery] = useState('');
  const [hidePrereleases, setHidePrereleases] = useState(false);
  const [selectedReleaseId, setSelectedReleaseId] = useState<number | null>(null);
  const [filterAnimSeq, setFilterAnimSeq] = useState(0);

  const telemetry = useMemo(() => summarizeReleaseTelemetry(releases), [releases]);
  const predecessorMap = useMemo(() => buildPredecessorTagMap(releases), [releases]);

  const activeSpotlight = useMemo(() => {
    if (selectedReleaseId !== null) {
      const matched = releases.find((rel) => rel.id === selectedReleaseId);
      if (matched) return matched;
    }
    return telemetry.spotlightRelease;
  }, [releases, selectedReleaseId, telemetry.spotlightRelease]);

  const isViewingLatest =
    !activeSpotlight ||
    !telemetry.spotlightRelease ||
    activeSpotlight.id === telemetry.spotlightRelease.id;

  const handleSelectRelease = useCallback((releaseId: number) => {
    setSelectedReleaseId(releaseId);
    setFilterAnimSeq((seq) => seq + 1);
  }, []);

  const handleResetToLatest = useCallback(() => {
    setSelectedReleaseId(null);
    setFilterAnimSeq((seq) => seq + 1);
  }, []);

  const historicalReleases = useMemo(() => {
    if (!activeSpotlight) return [];
    const spotlightId = activeSpotlight.id;
    return releases.filter((rel) => rel.id !== spotlightId);
  }, [releases, activeSpotlight]);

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
      <SourceBranchReleaseCard
        owner={owner}
        repo={repo}
        defaultBranch={defaultBranch}
        detectedOS={detectedOS}
        primaryLanguage={primaryLanguage}
        languages={languages}
        topics={topics}
        category={category}
        platforms={platforms}
        readme={readme}
        installHint={installHint}
      />
    );
  }

  const spotlight = activeSpotlight;

  return (
    <div className="space-y-6">
      {/* 1. Release Telemetry Strip */}
      <div
        role="region"
        aria-label="Release summary metrics"
        className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-200 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
      >
        <div className="bg-white dark:bg-[#121620] px-4 py-3.5 min-w-0">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isViewingLatest ? 'Latest version' : 'Selected version'}
          </div>
          <div className="mt-1 min-w-0">
            <SpringVersionBadge
              version={spotlight?.tag_name || '—'}
              title={spotlight?.tag_name}
              className="font-mono text-sm font-semibold text-[#111318] dark:text-slate-100 max-w-full truncate tabular-nums cursor-pointer"
            />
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

      {/* 2. Selected / Latest Release Spotlight */}
      {spotlight && (
        <LatestReleaseSpotlight
          release={spotlight}
          releases={releases}
          previousTag={predecessorMap.get(spotlight.id)}
          owner={owner}
          repo={repo}
          defaultBranch={defaultBranch}
          detectedOS={detectedOS}
          isLatest={isViewingLatest}
          onSelectRelease={handleSelectRelease}
          onResetToLatest={handleResetToLatest}
          primaryLanguage={primaryLanguage}
          languages={languages}
          topics={topics}
          category={category}
          platforms={platforms}
          readme={readme}
          installHint={installHint}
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
                    onClick={() => {
                      setFilterQuery('');
                      setVisibleCount(INITIAL_TIMELINE_VISIBLE);
                      setFilterAnimSeq((seq) => seq + 1);
                    }}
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
                      setFilterAnimSeq((seq) => seq + 1);
                    }}
                    className="rounded border-slate-300 dark:border-slate-600 text-[#1D4ED8] focus:ring-[#1D4ED8]"
                  />
                  <span>Stable only</span>
                </label>
              )}
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {visibleTimeline.length === 0 ? (
              <motion.div
                key="timeline-empty"
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -8, scale: 0.985 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { duration: 0.24, ease: [0.21, 0.47, 0.32, 0.98] }
                }
                className="bg-white dark:bg-[#121620] rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center"
              >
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
                    setVisibleCount(INITIAL_TIMELINE_VISIBLE);
                    setFilterAnimSeq((seq) => seq + 1);
                  }}
                  className="mt-3 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Reset filters
                </button>
              </motion.div>
            ) : (
              <motion.div
                key={`timeline-results-${filterAnimSeq}`}
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16 }}
              >
                <ol className="list-none m-0 p-0">
                  <AnimatePresence initial={false}>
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
                        index={idx}
                        animateOnFilter={filterAnimSeq > 0 || filterQuery.trim().length > 0}
                        onSelectRelease={handleSelectRelease}
                        primaryLanguage={primaryLanguage}
                        languages={languages}
                        topics={topics}
                        category={category}
                        platforms={platforms}
                        readme={readme}
                        installHint={installHint}
                      />
                    ))}
                  </AnimatePresence>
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
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}
    </div>
  );
});

export default ReleasesTab;
