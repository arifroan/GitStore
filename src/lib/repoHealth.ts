import type { StoreApp } from '../types/store';
import { formatCompactNumber, formatRelativeDate } from './githubApi';

export type HealthTone = 'emerald' | 'blue' | 'amber' | 'red';
export type HealthTier = 'Excellent' | 'Healthy' | 'Fair' | 'Needs Care' | 'Archived';
export type HealthGrade = 'A+' | 'A' | 'B' | 'C' | 'D';

export interface RepoHealthFactor {
  id: 'recency' | 'frequency' | 'issues' | 'governance';
  label: string;
  score: number;
  maxScore: number;
  pct: number;
  detail: string;
}

export interface RepoHealthLiveSignals {
  weeklyCommits?: number | null;
  releaseCount?: number | null;
  latestReleaseDate?: string | null;
  contributorCount?: number | null;
  hasLicense?: boolean;
}

export interface RepoHealthSummary {
  score: number;
  grade: HealthGrade;
  tier: HealthTier;
  tone: HealthTone;
  lastUpdatedLabel: string;
  issuesLabel: string;
  cadenceLabel: string;
  governanceLabel: string;
  factors: RepoHealthFactor[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function getDaysSince(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, (Date.now() - parsed) / DAY_MS);
}

function hasExplicitOpenLicense(app: StoreApp, liveHasLicense?: boolean): boolean {
  if (typeof liveHasLicense === 'boolean') return liveHasLicense;
  const lic = (app.license || '').trim().toLowerCase();
  return (
    lic.length > 0 &&
    lic !== 'unknown' &&
    lic !== 'none' &&
    lic !== 'no license' &&
    lic !== 'unlicensed'
  );
}

/**
 * Computes a transparent 0-100 repository maintenance health score and letter grade (A+..D)
 * from four verifiable signals:
 *  1. Last update recency (35 pts)
 *  2. Commit & maintenance cadence (25 pts)
 *  3. Open issue backlog relative to project scale (20 pts)
 *  4. Governance, license clarity & release cadence (20 pts)
 */
export function computeRepoHealth(
  app: StoreApp,
  live?: RepoHealthLiveSignals
): RepoHealthSummary {
  const daysSinceUpdate = getDaysSince(app.updatedAt);
  const lastUpdatedLabel = app.updatedAt ? formatRelativeDate(app.updatedAt) : 'Unknown';

  // 1. Last Update Recency (max 35)
  let recencyScore = 21;
  let recencyDetail = lastUpdatedLabel;
  if (app.archived) {
    recencyScore = 3;
    recencyDetail = `Archived (${lastUpdatedLabel})`;
  } else if (daysSinceUpdate !== null) {
    if (daysSinceUpdate <= 3) recencyScore = 35;
    else if (daysSinceUpdate <= 7) recencyScore = 33;
    else if (daysSinceUpdate <= 14) recencyScore = 30;
    else if (daysSinceUpdate <= 30) recencyScore = 26;
    else if (daysSinceUpdate <= 60) recencyScore = 20;
    else if (daysSinceUpdate <= 120) recencyScore = 14;
    else if (daysSinceUpdate <= 240) recencyScore = 8;
    else recencyScore = 4;
  }

  // 2. Commit & Maintenance Cadence (max 25)
  let frequencyScore = 15;
  let cadenceLabel = 'Steady pace';
  let frequencyDetail = 'Steady pace';

  const effectiveWeeklyCommits =
    typeof live?.weeklyCommits === 'number' && Number.isFinite(live.weeklyCommits)
      ? live.weeklyCommits
      : app.weeklyCommits;

  if (app.archived) {
    frequencyScore = 2;
    cadenceLabel = 'Read-only';
    frequencyDetail = 'Repository archived';
  } else if (
    typeof effectiveWeeklyCommits === 'number' &&
    Number.isFinite(effectiveWeeklyCommits)
  ) {
    const wk = Math.max(0, Math.round(effectiveWeeklyCommits));
    cadenceLabel = `${wk}/wk commits`;
    frequencyDetail = `${wk} commits/wk`;
    if (wk >= 50) frequencyScore = 25;
    else if (wk >= 25) frequencyScore = 23;
    else if (wk >= 12) frequencyScore = 21;
    else if (wk >= 6) frequencyScore = 18;
    else if (wk >= 3) frequencyScore = 14;
    else if (wk >= 1) frequencyScore = 10;
    else frequencyScore = 4;
  } else {
    const forks = Math.max(0, app.forks ?? 0);
    const createdDays = getDaysSince(app.createdAt);
    const ageYears = createdDays ? Math.max(createdDays / 365, 0.25) : 2;
    const forksPerYear = forks / ageYears;

    if (daysSinceUpdate !== null && daysSinceUpdate <= 7) {
      frequencyScore = forksPerYear >= 500 ? 24 : forksPerYear >= 120 ? 22 : 19;
      cadenceLabel = forksPerYear >= 500 ? 'High cadence' : 'Active cadence';
    } else if (daysSinceUpdate !== null && daysSinceUpdate <= 30) {
      frequencyScore = forksPerYear >= 300 ? 20 : 16;
      cadenceLabel = 'Steady cadence';
    } else if (daysSinceUpdate !== null && daysSinceUpdate <= 90) {
      frequencyScore = 12;
      cadenceLabel = 'Moderate pace';
    } else {
      frequencyScore = 6;
      cadenceLabel = 'Low cadence';
    }
    frequencyDetail = cadenceLabel;
  }

  // 3. Open Issue Backlog Ratio (max 20)
  let issuesScore = 14;
  let issuesLabel = 'Issues n/a';
  let issuesDetail = 'No issue count';

  if (typeof app.openIssues === 'number' && Number.isFinite(app.openIssues)) {
    const open = Math.max(0, app.openIssues);
    const scale = Math.max(app.stars + (app.forks ?? 0) * 2, 120);
    const ratio = open / scale;
    issuesLabel = `${formatCompactNumber(open)} open`;
    issuesDetail = `${open.toLocaleString('en-US')} open`;

    if (open === 0) {
      issuesScore = app.archived ? 10 : 19;
    } else if (ratio <= 0.012) issuesScore = 20;
    else if (ratio <= 0.025) issuesScore = 18;
    else if (ratio <= 0.045) issuesScore = 16;
    else if (ratio <= 0.08) issuesScore = 13;
    else if (ratio <= 0.14) issuesScore = 10;
    else issuesScore = 6;
  }

  // 4. Governance, License Clarity & Release Cadence (max 20)
  const licensed = hasExplicitOpenLicense(app, live?.hasLicense);
  let governanceScore = licensed ? 10 : 3;
  const hasReleaseVersion = Boolean(
    app.latestVersion &&
      app.latestVersion !== app.defaultBranch &&
      app.latestVersion.toLowerCase() !== 'main' &&
      app.latestVersion.toLowerCase() !== 'master'
  );
  const releaseDays = getDaysSince(live?.latestReleaseDate);

  if (typeof live?.releaseCount === 'number' && live.releaseCount > 0) {
    if (releaseDays !== null && releaseDays <= 60) {
      governanceScore += 10;
    } else if (releaseDays !== null && releaseDays <= 180) {
      governanceScore += 8;
    } else {
      governanceScore += 6;
    }
  } else if (hasReleaseVersion) {
    governanceScore += 8;
  } else if (app.stars >= 5000) {
    governanceScore += 5;
  } else {
    governanceScore += 3;
  }

  if (typeof live?.contributorCount === 'number' && live.contributorCount >= 20) {
    governanceScore = Math.min(20, governanceScore + 2);
  }
  if (app.archived) {
    governanceScore = Math.min(governanceScore, 8);
  }

  const governanceLabel = licensed
    ? hasReleaseVersion
      ? `${app.license} · ${app.latestVersion}`
      : app.license
    : 'License unclear';

  const rawScore = Math.round(recencyScore + frequencyScore + issuesScore + governanceScore);
  const score = app.archived
    ? Math.min(rawScore, 35)
    : Math.min(100, Math.max(5, rawScore));

  let grade: HealthGrade;
  let tier: HealthTier;
  let tone: HealthTone;
  if (app.archived) {
    grade = 'D';
    tier = 'Archived';
    tone = 'red';
  } else if (score >= 92) {
    grade = 'A+';
    tier = 'Excellent';
    tone = 'emerald';
  } else if (score >= 82) {
    grade = 'A';
    tier = 'Excellent';
    tone = 'emerald';
  } else if (score >= 70) {
    grade = 'B';
    tier = 'Healthy';
    tone = 'blue';
  } else if (score >= 55) {
    grade = 'C';
    tier = 'Fair';
    tone = 'amber';
  } else {
    grade = 'D';
    tier = 'Needs Care';
    tone = 'red';
  }

  const factors: RepoHealthFactor[] = [
    {
      id: 'recency',
      label: 'Last update',
      score: recencyScore,
      maxScore: 35,
      pct: Math.round((recencyScore / 35) * 100),
      detail: recencyDetail,
    },
    {
      id: 'frequency',
      label: 'Commit velocity',
      score: frequencyScore,
      maxScore: 25,
      pct: Math.round((frequencyScore / 25) * 100),
      detail: frequencyDetail,
    },
    {
      id: 'issues',
      label: 'Issue ratio',
      score: issuesScore,
      maxScore: 20,
      pct: Math.round((issuesScore / 20) * 100),
      detail: issuesDetail,
    },
    {
      id: 'governance',
      label: 'License & releases',
      score: governanceScore,
      maxScore: 20,
      pct: Math.round((governanceScore / 20) * 100),
      detail: governanceLabel,
    },
  ];

  return {
    score,
    grade,
    tier,
    tone,
    lastUpdatedLabel,
    issuesLabel,
    cadenceLabel,
    governanceLabel,
    factors,
  };
}
