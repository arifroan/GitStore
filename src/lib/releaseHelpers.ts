import type { GitHubRelease, GitHubReleaseAsset } from '../types/store';
import {
  detectAssetPlatform,
  formatBytes,
  formatCompactNumber,
  toSafeExternalUrl,
  type AssetPlatform,
} from './githubApi';
import type { DetectedOS } from './installSuggestions';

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
    return {
      id: asset.id,
      name: asset.name,
      platform,
      sizeLabel: asset.size > 0 ? formatBytes(asset.size) : '—',
      downloadsLabel: asset.download_count > 0 ? formatCompactNumber(asset.download_count) : '—',
      downloadCount: asset.download_count || 0,
      dlUrl: toSafeExternalUrl(asset.browser_download_url),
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
