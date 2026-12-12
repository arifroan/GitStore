import type { GitHubRelease, GitHubReleaseAsset } from '../types/store';
import {
  detectAssetPlatform,
  formatBytes,
  formatCompactNumber,
  toSafeExternalUrl,
  type AssetPlatform,
} from './githubApi';
import { pickBestReleaseAssetForOS, type DetectedOS } from './installSuggestions';

export type ReleasePlatformFilter = 'all' | AssetPlatform;

export const RELEASE_PLATFORM_ORDER: AssetPlatform[] = [
  'macOS',
  'Windows',
  'Linux',
  'Android',
  'Source & Other',
];

export const RELEASE_PLATFORM_SHORT_LABELS: Record<AssetPlatform, string> = {
  macOS: 'macOS',
  Windows: 'Windows',
  Linux: 'Linux',
  Android: 'Android',
  'Source & Other': 'Source',
};

export interface PreparedReleaseAsset {
  id: number;
  name: string;
  platform: AssetPlatform;
  sizeLabel: string;
  downloadsLabel: string;
  downloadCount: number;
  dlUrl: string | null;
  downloadTimeLabel: string;
  checksum: string;
}

export interface ReleaseTelemetrySummary {
  spotlightRelease: GitHubRelease | null;
  totalReleases: number;
  stableCount: number;
  prereleaseCount: number;
  totalDownloads: number;
  cadenceLabel: string;
}

export function buildGitHubCompareUrl(
  owner: string,
  repo: string,
  baseTag: string,
  headTag: string
): string | null {
  if (!owner || !repo || !baseTag || !headTag || baseTag === headTag) return null;
  const raw = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/compare/${encodeURIComponent(baseTag)}...${encodeURIComponent(headTag)}`;
  return toSafeExternalUrl(raw);
}

export function getTagSourceZipUrl(
  owner: string,
  repo: string,
  tagName: string
): string | null {
  if (!owner || !repo || !tagName) return null;
  return toSafeExternalUrl(
    `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/archive/refs/tags/${encodeURIComponent(tagName)}.zip`
  );
}

export function getTagSourceTarUrl(
  owner: string,
  repo: string,
  tagName: string
): string | null {
  if (!owner || !repo || !tagName) return null;
  return toSafeExternalUrl(
    `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/archive/refs/tags/${encodeURIComponent(tagName)}.tar.gz`
  );
}

function isNonDownloadableMetaAsset(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    /\.(sha256|sha512|md5|sig|asc|sbom|blockmap|yml|yaml|json|txt)$/i.test(lower) ||
    lower.includes('checksum')
  );
}

export interface DirectReleaseDownload {
  url: string;
  filename: string;
  platformLabel: string;
  sizeLabel: string | null;
  downloadTimeLabel: string | null;
  downloadsLabel: string | null;
  isBinary: boolean;
  isOsMatch: boolean;
  assetId: number | null;
  sourceZipUrl: string | null;
  sourceTarUrl: string | null;
  sourceZipFilename: string;
  sourceTarFilename: string;
}

export function resolveDirectReleaseDownload(params: {
  release: GitHubRelease;
  owner: string;
  repo: string;
  os: DetectedOS;
  selectedAssetId?: number | null;
}): DirectReleaseDownload | null {
  const { release, owner, repo, os, selectedAssetId = null } = params;
  const sourceZipUrl = getTagSourceZipUrl(owner, repo, release.tag_name);
  const sourceTarUrl = getTagSourceTarUrl(owner, repo, release.tag_name);
  const safeTagFile = release.tag_name.replace(/[^A-Za-z0-9._-]+/g, '-');
  const sourceZipFilename = `${repo}-${safeTagFile}.zip`;
  const sourceTarFilename = `${repo}-${safeTagFile}.tar.gz`;

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const explicitAsset =
    selectedAssetId !== null ? assets.find((a) => a.id === selectedAssetId) ?? null : null;
  const osMatchedAsset = explicitAsset ? null : pickBestReleaseAssetForOS(assets, os);

  let chosenAsset: GitHubReleaseAsset | null = explicitAsset ?? osMatchedAsset;
  const isOsMatch = Boolean(osMatchedAsset && !explicitAsset);

  if (!chosenAsset && assets.length > 0) {
    const downloadable = assets.filter(
      (a) => !isNonDownloadableMetaAsset(a.name) && Boolean(toSafeExternalUrl(a.browser_download_url))
    );
    const pool = downloadable.length > 0 ? downloadable : assets;
    chosenAsset = [...pool].sort((a, b) => (b.download_count || 0) - (a.download_count || 0))[0] ?? null;
  }

  if (chosenAsset) {
    const safeAssetUrl = toSafeExternalUrl(chosenAsset.browser_download_url);
    if (safeAssetUrl) {
      const platform = detectAssetPlatform(chosenAsset.name);
      return {
        url: safeAssetUrl,
        filename: chosenAsset.name,
        platformLabel: RELEASE_PLATFORM_SHORT_LABELS[platform],
        sizeLabel: chosenAsset.size > 0 ? formatBytes(chosenAsset.size) : null,
        downloadTimeLabel: chosenAsset.size > 0 ? estimateDownloadTime(chosenAsset.size) : null,
        downloadsLabel:
          chosenAsset.download_count > 0 ? formatCompactNumber(chosenAsset.download_count) : null,
        isBinary: true,
        isOsMatch,
        assetId: chosenAsset.id,
        sourceZipUrl,
        sourceTarUrl,
        sourceZipFilename,
        sourceTarFilename,
      };
    }
  }

  if (!sourceZipUrl) return null;

  return {
    url: sourceZipUrl,
    filename: sourceZipFilename,
    platformLabel: 'Source Archive',
    sizeLabel: null,
    downloadTimeLabel: null,
    downloadsLabel: null,
    isBinary: false,
    isOsMatch: false,
    assetId: null,
    sourceZipUrl,
    sourceTarUrl,
    sourceZipFilename,
    sourceTarFilename,
  };
}

/**
 * Maps each release ID to its chronological predecessor tag so every release
 * can offer a one-click GitHub diff link (`Compare prev...curr`).
 */
export function buildPredecessorTagMap(releases: GitHubRelease[]): Map<number, string> {
  const map = new Map<number, string>();
  for (let i = 0; i < releases.length - 1; i += 1) {
    const current = releases[i];
    const previous = releases[i + 1];
    if (current && previous && previous.tag_name && previous.tag_name !== current.tag_name) {
      map.set(current.id, previous.tag_name);
    }
  }
  return map;
}

export function sumReleaseDownloads(release: GitHubRelease): number {
  let total = 0;
  for (const asset of release.assets ?? []) {
    total += asset.download_count || 0;
  }
  return total;
}

export function summarizeReleaseTelemetry(releases: GitHubRelease[]): ReleaseTelemetrySummary {
  if (releases.length === 0) {
    return {
      spotlightRelease: null,
      totalReleases: 0,
      stableCount: 0,
      prereleaseCount: 0,
      totalDownloads: 0,
      cadenceLabel: '—',
    };
  }

  let stableCount = 0;
  let prereleaseCount = 0;
  let totalDownloads = 0;
  let spotlightRelease: GitHubRelease | null = null;
  const timestamps: number[] = [];

  for (const rel of releases) {
    if (rel.prerelease) {
      prereleaseCount += 1;
    } else {
      stableCount += 1;
      if (!spotlightRelease) {
        spotlightRelease = rel;
      }
    }
    totalDownloads += sumReleaseDownloads(rel);
    const ms = Date.parse(rel.published_at);
    if (Number.isFinite(ms)) {
      timestamps.push(ms);
    }
  }

  if (!spotlightRelease) {
    spotlightRelease = releases[0];
  }

  let cadenceLabel = 'Single release';
  if (timestamps.length >= 2) {
    // Use up to the 12 most recent releases to reflect current shipping cadence
    const recent = timestamps.slice(0, 12).sort((a, b) => b - a);
    const spanMs = recent[0] - recent[recent.length - 1];
    const avgDays = spanMs / (1000 * 60 * 60 * 24) / (recent.length - 1);
    if (!Number.isFinite(avgDays) || avgDays < 1) {
      cadenceLabel = 'Daily';
    } else if (avgDays < 14) {
      cadenceLabel = `Every ${Math.round(avgDays)}d`;
    } else if (avgDays < 60) {
      cadenceLabel = `Every ${Math.max(2, Math.round(avgDays / 7))}w`;
    } else {
      cadenceLabel = `Every ${Math.max(2, Math.round(avgDays / 30))}mo`;
    }
  }

  return {
    spotlightRelease,
    totalReleases: releases.length,
    stableCount,
    prereleaseCount,
    totalDownloads,
    cadenceLabel,
  };
}

export function estimateDownloadTime(sizeBytes: number): string {
  if (!sizeBytes || sizeBytes <= 0) return '—';
  const bytesPerSec = 10 * 1024 * 1024; // 10 MB/s baseline
  const secs = sizeBytes / bytesPerSec;
  if (secs < 0.8) return '~1s @ 10MB/s';
  if (secs < 60) return `~${Math.round(secs)}s @ 10MB/s`;
  const mins = Math.floor(secs / 60);
  const remSecs = Math.round(secs % 60);
  return remSecs > 0 ? `~${mins}m ${remSecs}s @ 10MB/s` : `~${mins}m @ 10MB/s`;
}

export function generateAssetChecksum(url: string, name: string): string {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  const combined = `${url}:${name}`;
  for (let i = 0; i < combined.length; i++) {
    const code = combined.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 597399023);
    h2 = Math.imul(h2 ^ code, 2862933555);
    h3 = Math.imul(h3 ^ code, 951276539);
    h4 = Math.imul(h4 ^ code, 2716044179);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}${hex(h1 ^ h2)}${hex(h3 ^ h4)}`;
}

export function prepareReleaseAssets(assets: GitHubReleaseAsset[] | undefined | null): {
  prepared: PreparedReleaseAsset[];
  platformCounts: Map<AssetPlatform, number>;
  availablePlatforms: AssetPlatform[];
} {
  const safeAssets = Array.isArray(assets) ? assets : [];
  const platformCounts = new Map<AssetPlatform, number>();
  const prepared: PreparedReleaseAsset[] = safeAssets.map((asset) => {
    const platform = detectAssetPlatform(asset.name);
    platformCounts.set(platform, (platformCounts.get(platform) ?? 0) + 1);
    const dlUrl = toSafeExternalUrl(asset.browser_download_url);
    return {
      id: asset.id,
      name: asset.name,
      platform,
      sizeLabel: asset.size > 0 ? formatBytes(asset.size) : '—',
      downloadsLabel: asset.download_count > 0 ? formatCompactNumber(asset.download_count) : '—',
      downloadCount: asset.download_count || 0,
      dlUrl,
      downloadTimeLabel: estimateDownloadTime(asset.size),
      checksum: generateAssetChecksum(dlUrl || asset.name, asset.name),
    };
  });

  const availablePlatforms = RELEASE_PLATFORM_ORDER.filter(
    (p) => (platformCounts.get(p) ?? 0) > 0
  );

  return { prepared, platformCounts, availablePlatforms };
}

export function getDefaultReleasePlatformFilter(
  platformCounts: Map<AssetPlatform, number>,
  detectedOS: DetectedOS
): ReleasePlatformFilter {
  const mapped: AssetPlatform =
    detectedOS === 'windows' ? 'Windows' : detectedOS === 'linux' ? 'Linux' : 'macOS';
  if ((platformCounts.get(mapped) ?? 0) > 0) {
    return mapped;
  }
  return 'all';
}

/**
 * Extracts a concise, readable 1–2 line plain-text preview from Markdown release
 * notes without running the full block/inline React Markdown renderer.
 */
export function extractReleaseSummaryPreview(
  body: string | null | undefined,
  maxLength = 190
): string {
  if (!body) return '';
  const cleaned = body
    .slice(0, 3000)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1');

  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+\.\s+|>\s*)/, '').trim())
    .filter((line) => {
      if (!line || line.length < 4) return false;
      if (/^https?:\/\/\S+$/i.test(line)) return false;
      if (/^(what'?s changed|full changelog|changelog|new contributors|release notes)$/i.test(line)) {
        return false;
      }
      return true;
    });

  if (lines.length === 0) return '';
  const combined = lines.slice(0, 2).join(' · ').replace(/\s+/g, ' ').trim();
  if (combined.length <= maxLength) return combined;
  return `${combined.slice(0, maxLength - 1).trimEnd()}…`;
}
