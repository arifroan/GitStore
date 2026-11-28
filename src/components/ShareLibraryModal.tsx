import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CollectionColor, LibraryCollection, LibraryItem } from '../types/store';
import {
  buildCloudShareUrl,
  buildCompactCollectionShareUrl,
  MAX_URL_SHARE_REPOS,
  type ActiveShareRoute,
} from '../lib/libraryShare';
import { publishSharedLibrarySnapshot } from '../lib/firebase';

interface ShareLibraryModalProps {
  open: boolean;
  items: LibraryItem[];
  activeCollection: LibraryCollection | null;
  scopeLabel: string;
  user: User | null;
  githubUsername: string | null;
  onClose: () => void;
  onPreviewSharedRoute: (route: ActiveShareRoute, url: string) => void;
}

export default function ShareLibraryModal({
  open,
  items,
  activeCollection,
  scopeLabel,
  user,
  githubUsername,
  onClose,
  onPreviewSharedRoute,
}: ShareLibraryModalProps) {
  const defaultTitle = useMemo(() => {
    if (activeCollection) return activeCollection.name;
    if (githubUsername) return `@${githubUsername}'s Curated Tools`;
    return scopeLabel === 'All Saved Repositories' ? 'My Curated GitHub Tools' : scopeLabel;
  }, [activeCollection, githubUsername, scopeLabel]);

  const defaultColor: CollectionColor = activeCollection?.color ?? 'blue';
  const curatorLabel = useMemo(() => {
    if (githubUsername) return `@${githubUsername}`;
    const name = user?.displayName?.trim();
    if (name && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name)) return name;
    return null;
  }, [githubUsername, user]);

  const canPublishCloud = Boolean(user && user.emailVerified);

  const [shareTitle, setShareTitle] = useState(defaultTitle);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [shareMode, setShareMode] = useState<'cloud' | 'url'>(canPublishCloud ? 'cloud' : 'url');
  const [shareUrl, setShareUrl] = useState('');
  const [activeRoute, setActiveRoute] = useState<ActiveShareRoute>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [truncatedCount, setTruncatedCount] = useState(0);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const hasNotesOrTags = useMemo(
    () => items.some((i) => Boolean(i.note?.trim()) || Boolean(i.tags && i.tags.length > 0)),
    [items]
  );

  // Sync title when modal opens or scope changes
  useEffect(() => {
    if (open) {
      setShareTitle(defaultTitle);
      setCopiedUrl(false);
      setError(null);
    }
  }, [open, defaultTitle]);

  const generateShareLink = useCallback(
    async (opts?: { forceCloud?: boolean; customTitle?: string; withNotes?: boolean }) => {
      if (items.length === 0) return;
      const effectiveTitle = (opts?.customTitle ?? shareTitle).trim() || defaultTitle;
      const effectiveIncludeNotes = opts?.withNotes ?? includeNotes;
      const tryCloud = opts?.forceCloud ?? canPublishCloud;

      setGenerating(true);
      setError(null);

      try {
        if (tryCloud && user && user.emailVerified) {
          try {
            const published = await publishSharedLibrarySnapshot(user, {
              title: effectiveTitle,
              curator: curatorLabel,
              color: defaultColor,
              items,
              includeNotes: effectiveIncludeNotes,
            });
            const url = buildCloudShareUrl(published.shareId);
            setShareMode('cloud');
            setShareUrl(url);
            setActiveRoute({ kind: 'cloud', shareId: published.shareId });
            setTruncatedCount(published.truncatedCount);
            return;
          } catch {
            // Fall through gracefully to self-contained compact URL so sharing never blocks
          }
        }

        const compact = buildCompactCollectionShareUrl({
          title: effectiveTitle,
          color: defaultColor,
          curator: curatorLabel,
          items,
        });
        const decodedParam = new URLSearchParams(compact.url.split('?')[1] || '').get('collection');
        setShareMode('url');
        setShareUrl(compact.url);
        setTruncatedCount(compact.truncatedCount);
        setActiveRoute(
          decodedParam
            ? {
                kind: 'url',
                snapshot: {
                  id: 'url-share',
                  source: 'url',
                  title: effectiveTitle,
                  curator: curatorLabel || undefined,
                  color: defaultColor,
                  createdAt: new Date().toISOString(),
                  items: items.slice(0, MAX_URL_SHARE_REPOS).map((item) => ({
                    fullName: item.fullName,
                    owner: item.owner,
                    repo: item.repo,
                    name: item.name,
                    description: item.description,
                    category: item.category,
                    language: item.language,
                    stars: item.stars,
                    defaultBranch: item.defaultBranch,
                  })),
                },
              }
            : null
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to generate a share link right now.'
        );
      } finally {
        setGenerating(false);
      }
    },
    [items, shareTitle, defaultTitle, includeNotes, canPublishCloud, user, curatorLabel, defaultColor]
  );

  // Auto-generate link when modal opens
  useEffect(() => {
    if (!open || items.length === 0) return;
    void generateShareLink({ customTitle: defaultTitle, withNotes: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Render crisp QR code whenever shareUrl changes
  useEffect(() => {
    let cancelled = false;
    if (!shareUrl) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: shareUrl.length > 500 ? 'L' : 'M',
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
  }, [shareUrl]);

  if (!open) return null;

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2000);
      } finally {
        textarea.remove();
      }
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const slug = shareTitle
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'library';
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `gitshelf-${slug}-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handlePreview = () => {
    if (!activeRoute || !shareUrl) return;
    onPreviewSharedRoute(activeRoute, shareUrl);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 dark:bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-library-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#1D4ED8]/10 dark:bg-[#3B82F6]/15 text-[#1D4ED8] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="share-library-modal-title"
                className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 truncate"
              >
                Share Library Collection
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {items.length} {items.length === 1 ? 'repository' : 'repositories'} ·{' '}
                {shareMode === 'cloud' ? 'Short cloud link' : 'Direct link'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Editable Share Title + Regenerate */}
          <div>
            <label
              htmlFor="share-collection-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Public collection title
            </label>
            <div className="flex items-center gap-2">
              <input
                id="share-collection-title"
                type="text"
                maxLength={80}
                value={shareTitle}
                onChange={(e) => setShareTitle(e.target.value)}
                placeholder="My Curated GitHub Tools"
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none focus:border-[#1D4ED8] dark:focus:border-[#60A5FA]"
              />
              <button
                type="button"
                onClick={() => void generateShareLink()}
                disabled={generating}
                title="Update link and QR code with this title"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>Update</span>
              </button>
            </div>
          </div>

          {/* Optional include notes toggle for signed-in cloud snapshots */}
          {canPublishCloud && hasNotesOrTags && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeNotes}
                onChange={(e) => {
                  const next = e.target.checked;
                  setIncludeNotes(next);
                  void generateShareLink({ withNotes: next });
                }}
                className="rounded border-slate-300 dark:border-slate-700 text-[#1D4ED8] focus:ring-[#1D4ED8]"
              />
              <span>Include my personal notes &amp; tags in this public snapshot</span>
            </label>
          )}

          {/* QR Code Showcase */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] p-5 flex flex-col items-center text-center">
            {generating ? (
              <div className="w-[184px] h-[184px] rounded-xl bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8] dark:text-[#60A5FA]" />
                <span>Generating link &amp; QR...</span>
              </div>
            ) : error ? (
              <div className="py-6 text-xs text-red-600 dark:text-red-400">{error}</div>
            ) : qrDataUrl ? (
              <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs">
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${shareTitle}`}
                  width={176}
                  height={176}
                  className="block w-[176px] h-[176px]"
                />
              </div>
            ) : (
              <div className="w-[184px] h-[184px] rounded-xl bg-white dark:bg-[#161B26] border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 px-4">
                <QrCode className="w-6 h-6 text-slate-400" />
                <span>QR unavailable for very long URLs — copy the link below.</span>
              </div>
            )}

            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
              Scan with any phone camera to open and import this collection
            </p>
            {truncatedCount > 0 && (
              <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                Includes first {items.length - truncatedCount} repositories ({truncatedCount} omitted to keep the link compact).
              </p>
            )}
          </div>

          {/* Public URL Field + Copy */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Link2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Public Share URL</span>
              </span>
              {!canPublishCloud && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sign in for shorter cloud links
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Public share URL"
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2 font-mono text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                disabled={!shareUrl || generating}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                  copiedUrl
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6] text-white'
                }`}
              >
                {copiedUrl ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{copiedUrl ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>
          </div>

          {/* Footer Secondary Actions */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl || generating}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Download QR (.png)</span>
            </button>
            <button
              type="button"
              onClick={handlePreview}
              disabled={!activeRoute || !shareUrl || generating}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161B26] text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>Preview Shared Page</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
