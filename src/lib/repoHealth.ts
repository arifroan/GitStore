import type { StoreApp } from '../types/store';
import { formatCompactNumber, formatRelativeDate } from './githubApi';

export type HealthTone = 'emerald' | 'blue' | 'amber' | 'red';
export type HealthTier = 'Excellent' | 'Healthy' | 'Fair' | 'Needs Care' | 'Archived';

export interface RepoHealthFactor {
  id: 'recency' | 'frequency' | 'issues';
  label: string;
  score: number;
  maxScore: number;
  pct: number;
  detail: string;
}

export interface RepoHealthSummary {
  score: number;
  tier: HealthTier;
  tone: HealthTone;
  lastUpdatedLabel: string;
  issuesLabel: string;
  cadenceLabel: string;
  factors: RepoHealthFactor[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function getDaysSince(iso: string | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, (Date.now() - parsed) / DAY_MS);
}

/**
 * Computes a 0-100 repository health score from three transparent maintenance signals:
 *  1. Last update recency (40 pts)
 *  2. Commit & maintenance frequency (30 pts)
 *  3. Open issue backlog ratio relative to project scale (30 pts)
 */
export function computeRepoHealth(app: StoreApp): RepoHealthSummary {
  const daysSinceUpdate = getDaysSince(app.updatedAt);
  const lastUpdatedLabel = app.updatedAt ? formatRelativeDate(app.updatedAt) : 'Unknown';

  // 1. Last Update Recency (max 40)
  let recencyScore = 24;
  let recencyDetail = lastUpdatedLabel;
  if (app.archived) {
    recencyScore = 4;
    recencyDetail = `Archived (${lastUpdatedLabel})`;
  } else if (daysSinceUpdate !== null) {
    if (daysSinceUpdate <= 3) {
      recencyScore = 40;
    } else if (daysSinceUpdate <= 7) {
      recencyScore = 37;
    } else if (daysSinceUpdate <= 14) {
      recencyScore = 33;
    } else if (daysSinceUpdate <= 30) {
      recencyScore = 28;
    } else if (daysSinceUpdate <= 60) {
      recencyScore = 22;
    } else if (daysSinceUpdate <= 120) {
      recencyScore = 15;
    } else if (daysSinceUpdate <= 240) {
      recencyScore = 9;
    } else {
      recencyScore = 4;
    }
  }

  // 2. Commit & Maintenance Frequency (max 30)
  let frequencyScore = 18;
  let cadenceLabel = 'Steady pace';
  let frequencyDetail = 'Steady pace';

  if (app.archived) {
    frequencyScore = 2;
    cadenceLabel = 'Read-only';
    frequencyDetail = 'Repository archived';
  } else if (typeof app.weeklyCommits === 'number' && Number.isFinite(app.weeklyCommits)) {
    const wk = Math.max(0, Math.round(app.weeklyCommits));
    cadenceLabel = `${wk}/wk commits`;
    frequencyDetail = `${wk} commits/wk`;
    if (wk >= 55) frequencyScore = 30;
    else if (wk >= 30) frequencyScore = 28;
    else if (wk >= 15) frequencyScore = 25;
    else if (wk >= 7) frequencyScore = 21;
    else if (wk >= 3) frequencyScore = 16;
    else if (wk >= 1) frequencyScore = 11;
    else frequencyScore = 5;
  } else {
    // Derive maintenance cadence from live push recency + contributor fork velocity
    const forks = Math.max(0, app.forks ?? 0);
    const createdDays = getDaysSince(app.createdAt);
    const ageYears = createdDays ? Math.max(createdDays / 365, 0.25) : 2;
    const forksPerYear = forks / ageYears;

    if (daysSinceUpdate !== null && daysSinceUpdate <= 7) {
      frequencyScore = forksPerYear >= 500 ? 29 : forksPerYear >= 120 ? 26 : 23;
      cadenceLabel = forksPerYear >= 500 ? 'High cadence' : 'Active cadence';
    } else if (daysSinceUpdate !== null && daysSinceUpdate <= 30) {
      frequencyScore = forksPerYear >= 300 ? 23 : 19;
      cadenceLabel = 'Steady cadence';
    } else if (daysSinceUpdate !== null && daysSinceUpdate <= 90) {
      frequencyScore = 14;
      cadenceLabel = 'Moderate pace';
    } else {
      frequencyScore = 7;
      cadenceLabel = 'Low cadence';
    }
    frequencyDetail = cadenceLabel;
  }

  // 3. Open Issue Backlog Ratio (max 30)
  let issuesScore = 22;
  let issuesLabel = 'Issues n/a';
  let issuesDetail = 'No issue count';

  if (typeof app.openIssues === 'number' && Number.isFinite(app.openIssues)) {
    const open = Math.max(0, app.openIssues);
    const scale = Math.max(app.stars + (app.forks ?? 0) * 2, 120);
    const ratio = open / scale;
    issuesLabel = `${formatCompactNumber(open)} open`;
    issuesDetail = `${open.toLocaleString('en-US')} open`;

    if (open === 0) {
      issuesScore = app.archived ? 15 : 29;
    } else if (ratio <= 0.012) {
      issuesScore = 30;
    } else if (ratio <= 0.025) {
      issuesScore = 27;
    } else if (ratio <= 0.045) {
      issuesScore = 23;
    } else if (ratio <= 0.08) {
      issuesScore = 19;
    } else if (ratio <= 0.14) {
      issuesScore = 14;
    } else {
      issuesScore = 9;
    }
  }

  const rawScore = Math.round(recencyScore + frequencyScore + issuesScore);
  const score = app.archived
    ? Math.min(rawScore, 35)
    : Math.min(100, Math.max(5, rawScore));

  let tier: HealthTier;
  let tone: HealthTone;
  if (app.archived) {
    tier = 'Archived';
    tone = 'red';
  } else if (score >= 85) {
    tier = 'Excellent';
    tone = 'emerald';
  } else if (score >= 70) {
    tier = 'Healthy';
    tone = 'blue';
  } else if (score >= 50) {
    tier = 'Fair';
    tone = 'amber';
  } else {
    tier = 'Needs Care';
    tone = 'red';
  }

  const factors: RepoHealthFactor[] = [
    {
      id: 'recency',
      label: 'Last update',
      score: recencyScore,
      maxScore: 40,
      pct: Math.round((recencyScore / 40) * 100),
      detail: recencyDetail,
    },
    {
      id: 'frequency',
      label: 'Commit frequency',
      score: frequencyScore,
      maxScore: 30,
      pct: Math.round((frequencyScore / 30) * 100),
      detail: frequencyDetail,
    },
    {
      id: 'issues',
      label: 'Open issues',
      score: issuesScore,
      maxScore: 30,
      pct: Math.round((issuesScore / 30) * 100),
      detail: issuesDetail,
    },
  ];

  return {
    score,
    tier,
    tone,
    lastUpdatedLabel,
    issuesLabel,
    cadenceLabel,
    factors,
  };
}
