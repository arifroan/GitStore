import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LibraryItem, StoreApp } from '../types/store';
import {
  buildCloudRepoShareUrl,
  buildDirectRepoShareUrl,
  type RepoDetailTabId,
} from '../lib/libraryShare';
import { publishSharedRepoLink } from '../lib/firebase';

interface ShareRepoModalProps {
  open: boolean;
  app: StoreApp;
  savedItem?: LibraryItem | null;
  currentTab: RepoDetailTabId;
  safeGitHubUrl: string;
  user: User | null;
  githubUsername: string | null;
  onClose: () => void;
  onOpenAuth?: () => void;
  onCopiedFeedback?: (label: string, detail: string) => void;
}

const TAB_LABELS: { id: RepoDetailTabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'readme', label: 'README' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'releases', label: 'Releases' },
  { id: 'dependencies', label: 'Dependencies' },
  { id: 'files', label: 'Source Files' },
  { id: 'details', label: 'Details' },
];

function parseTagInput(raw: string): string[] {
  const parts = raw.split(/[,#]/);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const cleaned = part.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 5) break;
  }
  return out;
}

async function copyTextSafe(text: string): Promise<boolean> {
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

export default function ShareRepoModal({
  open,
  app,
  savedItem,
  currentTab,
  safeGitHubUrl,
  user,
  githubUsername,
  onClose,
  onOpenAuth,
  onCopiedFeedback,
}: ShareRepoModalProps) {
  const canPublishCloud = Boolean(user && user.emailVerified);

  const curatorLabel = useMemo(() => {
    if (githubUsername) return `@${githubUsername}`;
    const name = user?.displayName?.trim();
    if (name && !name.includes('@gmail.') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name)) {
      return name.slice(0, 60);
    }
    return null;
  }, [githubUsername, user]);

  const initialNote = savedItem?.note?.trim() ?? '';
  const initialTagsText = (savedItem?.tags ?? []).join(', ');

  const [noteInput, setNoteInput] = useState(initialNote);
  const [tagsInput, setTagsInput] = useState(initialTagsText);
  const [targetTab, setTargetTab] = useState<RepoDetailTabId>(currentTab);
  const [shareMode, setShareMode] = useState<'cloud' | 'url'>(canPublishCloud ? 'cloud' : 'url');
  const [shareUrl, setShareUrl] = useState('');
  const [shareId, setShareId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedGithub, setCopiedGithub] = useState(false);
  const [lastPublishedKey, setLastPublishedKey] = useState('');

  const currentConfigKey = useMemo(() => {
    const parsedTags = parseTagInput(tagsInput).join('|');
    return `${noteInput.trim()}::${parsedTags}::${targetTab}::${canPublishCloud ? 'cloud' : 'url'}`;
  }, [noteInput, tagsInput, targetTab, canPublishCloud]);

  const hasUnpublishedChanges = Boolean(shareUrl) && currentConfigKey !== lastPublishedKey;

  const generateLink = useCallback(
    async (opts?: { note?: string; tagsRaw?: string; tab?: RepoDetailTabId }) => {
      const effectiveNote = (opts?.note ?? noteInput).trim().slice(0, 500);
      const effectiveTags = parseTagInput(opts?.tagsRaw ?? tagsInput);
      const effectiveTab = opts?.tab ?? targetTab;
      const nextKey = `${effectiveNote}::${effectiveTags.join('|')}::${effectiveTab}::${
        canPublishCloud ? 'cloud' : 'url'
      }`;

      setGenerating(true);
      setError(null);
      setCopiedUrl(false);

      try {
        if (canPublishCloud && user && user.emailVerified) {
          try {
            const published = await publishSharedRepoLink(user, {
              owner: app.owner,
              repo: app.repo,
              name: app.name,
              description: app.description || app.tagline || '',
              category: app.category || 'Developer Tools',
              language: app.language || 'Multi-language',
              stars: app.stars ?? 0,
              defaultBranch: app.defaultBranch || 'main',
              curator: curatorLabel,
              note: effectiveNote || null,
              tags: effectiveTags,
              activeTab: effectiveTab,
            });
            const url = buildCloudRepoShareUrl(published.shareId);
            setShareMode('cloud');
            setShareId(published.shareId);
            setShareUrl(url);
            setLastPublishedKey(nextKey);
            return;
          } catch {
            // Fall through gracefully to persistent self-contained URL so sharing is never blocked
          }
        }

        const directUrl = buildDirectRepoShareUrl({
          owner: app.owner,
          repo: app.repo,
          curator: curatorLabel,
          note: effectiveNote || null,
          tags: effectiveTags,
          activeTab: effectiveTab,
        });
        setShareMode('url');
        setShareId(null);
        setShareUrl(directUrl);
        setLastPublishedKey(nextKey);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to generate a shareable link right now.'
        );
      } finally {
        setGenerating(false);
      }
    },
    [
      noteInput,
      tagsInput,
      targetTab,
      canPublishCloud,
      user,
      app.owner,
      app.repo,
      app.name,
      app.description,
      app.tagline,
      app.category,
      app.language,
      app.stars,
      app.defaultBranch,
      curatorLabel,
    ]
  );

  // Reset form state and mint a fresh link whenever the modal opens
  useEffect(() => {
    if (!open) return;
    setNoteInput(initialNote);
    setTagsInput(initialTagsText);
    setTargetTab(currentTab);
    setCopiedUrl(false);
    setCopiedGithub(false);
    setError(null);
    void generateLink({
      note: initialNote,
      tagsRaw: initialTagsText,
      tab: currentTab,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, app.owner, app.repo]);

  // Generate QR code whenever shareUrl changes
  useEffect(() => {
    if (!open || !shareUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 168,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#111318',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, shareUrl]);

  // Escape key closes modal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    const ok = await copyTextSafe(shareUrl);
    if (ok) {
      setCopiedUrl(true);
      onCopiedFeedback?.('Share link copied', `${app.owner}/${app.repo}`);
      window.setTimeout(() => setCopiedUrl(false), 2200);
    }
  };

  const handleCopyGitHubUrl = async () => {
    const ok = await copyTextSafe(safeGitHubUrl);
    if (ok) {
      setCopiedGithub(true);
      onCopiedFeedback?.('GitHub URL copied', safeGitHubUrl);
      window.setTimeout(() => setCopiedGithub(false), 2000);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `gitshelf-${app.owner}-${app.repo}-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const parsedTagsPreview = parseTagInput(tagsInput);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-repo-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
              <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Share Curated Finding</span>
            </div>
            <h2
              id="share-repo-modal-title"
              className="mt-1 font-display text-lg font-semibold text-[#111318] dark:text-slate-100 truncate"
            >
              {app.name}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
              {app.owner}/{app.repo}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-6 py-5 overflow-y-auto space-y-5">
          {/* Generated Persistent Link Section */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label
                htmlFor="share-repo-url-input"
                className="text-xs font-semibold text-[#111318] dark:text-slate-200"
              >
                Persistent Shareable Link
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {shareMode === 'cloud' && shareId ? (
                  <>
                    Cloud permalink · <span className="font-mono text-slate-700 dark:text-slate-300">{shareId}</span>
                  </>
                ) : (
                  'Direct deep link'
                )}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Link2
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="share-repo-url-input"
                  type="text"
                  readOnly
                  value={generating ? 'Generating persistent link...' : shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full pl-8 pr-3 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                />
              </div>

              <button
                type="button"
                onClick={handleCopyShareUrl}
                disabled={generating || !shareUrl}
                className={`px-4 py-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                  copiedUrl
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white'
                }`}
              >
                {generating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : copiedUrl ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{copiedUrl ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>

            {error && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400" role="alert">
                {error}
              </p>
            )}

            {!canPublishCloud && onOpenAuth && (
              <div className="mt-2.5 flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {user && !user.emailVerified
                    ? 'Verify your email to mint short cloud-hosted permalinks.'
                    : 'Sign in to mint short cloud-hosted permalinks stored in your account.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {user ? 'Verify account' : 'Sign in'}
                </button>
              </div>
            )}
          </div>

          {/* Curated Finding Context */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111318] dark:text-slate-200">
                Curated Context (Optional)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Shown to recipients when they open this link
              </span>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="share-repo-note"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Finding note
                </label>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {noteInput.length}/500
                </span>
              </div>
              <textarea
                id="share-repo-note"
                rows={2}
                maxLength={500}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Why is this repository worth bookmarking? e.g. Great lightweight alternative for local builds."
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7">
                <label
                  htmlFor="share-repo-tags"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Tags (up to 5, comma-separated)
                </label>
                <input
                  id="share-repo-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="cli, rust, productivity"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                />
                {parsedTagsPreview.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {parsedTagsPreview.map((tag) => (
                      <span key={tag}>#{tag}</span>
                    ))}
                  </div>
                )}
              </div>

              <div className="sm:col-span-5">
                <label
                  htmlFor="share-repo-tab"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Open directly to tab
                </label>
                <select
                  id="share-repo-tab"
                  value={targetTab}
                  onChange={(e) => setTargetTab(e.target.value as RepoDetailTabId)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
                >
                  {TAB_LABELS.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {hasUnpublishedChanges && (
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-xs text-amber-700 dark:text-amber-400">
                  Update the share link to include your note, tags, or tab selection.
                </span>
                <button
                  type="button"
                  onClick={() => void generateLink()}
                  disabled={generating}
                  className="px-3 py-1.5 rounded-lg border border-[#1D4ED8]/30 bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-[#60A5FA]/40 dark:bg-[#3B82F6]/15 dark:text-[#60A5FA] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-[#1D4ED8]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                  <span>Update Link</span>
                </button>
              </div>
            )}
          </div>

          {/* QR Code & Secondary Utility Row */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-20 h-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1.5 flex items-center justify-center shrink-0">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR code for ${app.owner}/${app.repo} share link`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                )}
              </div>
              <div className="text-xs space-y-1">
                <div className="font-medium text-[#111318] dark:text-slate-100">
                  Scan or save QR code
                </div>
                <p className="text-slate-500 dark:text-slate-400 max-w-[220px]">
                  Opens {app.owner}/{app.repo} directly on any device.
                </p>
                {qrDataUrl && (
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PNG</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCopyGitHubUrl}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedGithub ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{copiedGithub ? 'GitHub URL Copied' : 'Copy GitHub URL'}</span>
              </button>
              {curatorLabel && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Attributed to <span className="font-medium text-slate-700 dark:text-slate-300">{curatorLabel}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
