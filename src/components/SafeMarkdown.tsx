import React, { memo, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckSquare,
  ChevronRight,
  Copy,
  Info,
  Lightbulb,
  Link2,
  MessageSquareWarning,
  Square,
  WrapText,
} from 'lucide-react';
import { toSafeExternalUrl } from '../lib/githubApi';
import {
  CODE_TOKEN_CLASSES,
  normalizeLanguageHint,
  tokenizeCodeLines,
} from '../lib/codeHighlighter';

export interface MarkdownHeading {
  level: number;
  text: string;
  slug: string;
}

interface SafeMarkdownProps {
  content: string;
  owner: string;
  repo: string;
  branch?: string;
  idPrefix?: string;
}

interface RenderContext {
  owner: string;
  repo: string;
  branch: string;
  idPrefix: string;
  refLinks: Map<string, string>;
  slugCounts: Map<string, number>;
}

const BADGE_HOSTS = [
  'img.shields.io',
  'shields.io',
  'badgen.net',
  'badge.fury.io',
  'codecov.io',
  'coveralls.io',
  'travis-ci.org',
  'travis-ci.com',
  'circleci.com',
  'github.com',
  'nodei.co',
  'opencollective.com',
  'repology.org',
  'deps.rs',
  'docs.rs',
  'crates.io',
  'pepy.tech',
  'komarev.com',
  'vercel.com',
  'netlify.com',
];

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&rarr;/g, '→')
    .replace(/&larr;/g, '←')
    .replace(/&copy;/g, '©');
}

export function stripMarkdownFormatting(text: string): string {
  return decodeHtmlEntities(
    text
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
      .replace(/<\/?[a-zA-Z][^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export function slugifyHeading(text: string): string {
  const cleaned = stripMarkdownFormatting(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
  return cleaned || 'section';
}

function nextUniqueSlug(baseText: string, slugCounts: Map<string, number>): string {
  const base = slugifyHeading(baseText);
  const seen = slugCounts.get(base) ?? 0;
  slugCounts.set(base, seen + 1);
  return seen === 0 ? base : `${base}-${seen}`;
}

export function extractMarkdownHeadings(content: string): MarkdownHeading[] {
  if (!content) return [];
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const headings: MarkdownHeading[] = [];
  const slugCounts = new Map<string, number>();
  let inFenceChar: string | null = null;
  let inFenceLen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();

    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const char = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFenceChar) {
        inFenceChar = char;
        inFenceLen = len;
      } else if (char === inFenceChar && len >= inFenceLen && trimmed === char.repeat(trimmed.length)) {
        inFenceChar = null;
        inFenceLen = 0;
      }
      continue;
    }

    if (inFenceChar) continue;

    // ATX heading (# to ### for clean TOC)
    const atx = trimmed.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?$/);
    if (atx) {
      const level = atx[1].length;
      const plain = stripMarkdownFormatting(atx[2]);
      if (plain) {
        const slug = nextUniqueSlug(plain, slugCounts);
        if (level <= 3) {
          headings.push({ level, text: plain, slug });
        }
      }
      continue;
    }

    // Setext heading
    if (
      i + 1 < lines.length &&
      trimmed &&
      !trimmed.startsWith('>') &&
      !trimmed.startsWith('-') &&
      !trimmed.startsWith('*') &&
      /^(={3,}|-{3,})$/.test(lines[i + 1].trim())
    ) {
      const level = lines[i + 1].trim().startsWith('=') ? 1 : 2;
      const plain = stripMarkdownFormatting(trimmed);
      if (plain) {
        const slug = nextUniqueSlug(plain, slugCounts);
        headings.push({ level, text: plain, slug });
      }
      i += 1;
    }
  }

  return headings;
}

export function estimateMarkdownReadMinutes(content: string): number {
  if (!content) return 0;
  const plain = stripMarkdownFormatting(content.replace(/```[\s\S]*?```/g, ' '));
  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  return Math.max(1, Math.round(words / 220));
}

function isBadgeImage(src: string, alt: string): boolean {
  try {
    const parsed = new URL(src);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (path.includes('badge.svg') || path.includes('/badge/') || path.includes('/badges/')) {
      return true;
    }
    if (BADGE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      if (host === 'github.com') {
        return path.includes('/actions/workflows/') || path.includes('/badge.svg');
      }
      return true;
    }
  } catch {
    // ignore invalid URL
  }
  return /\b(badge|build|ci|license|version|npm|pypi|crates|downloads|coverage|stars|discord)\b/i.test(alt);
}

export function resolveGitHubHref(
  rawUrl: string,
  owner: string,
  repo: string,
  branch: string
): { kind: 'external' | 'anchor'; href: string } | null {
  const trimmed = rawUrl.trim().replace(/^<|>$/g, '');
  if (!trimmed) return null;

  if (trimmed.startsWith('#')) {
    const anchorSlug = trimmed.slice(1).trim().toLowerCase();
    if (!anchorSlug) return null;
    return { kind: 'anchor', href: anchorSlug };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const safe = toSafeExternalUrl(trimmed);
    return safe ? { kind: 'external', href: safe } : null;
  }

  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) {
    return { kind: 'external', href: trimmed };
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    // Block javascript:, data:, vbscript:, file:, etc.
    return null;
  }

  const cleanRel = trimmed.replace(/^\.?\//, '');
  return {
    kind: 'external',
    href: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${encodeURIComponent(branch)}/${cleanRel}`,
  };
}

export function resolveGitHubImageSrc(
  rawUrl: string,
  owner: string,
  repo: string,
  branch: string
): string | null {
  const trimmed = rawUrl.trim().replace(/^<|>$/g, '');
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    const safe = toSafeExternalUrl(trimmed);
    if (!safe) return null;
    // Convert github.com/:owner/:repo/blob/:branch/... image links to raw URLs so they render properly
    try {
      const parsed = new URL(safe);
      if (parsed.hostname === 'github.com' && parsed.pathname.includes('/blob/')) {
        const rawPath = parsed.pathname.replace('/blob/', '/');
        return `https://raw.githubusercontent.com${rawPath}`;
      }
    } catch {
      // keep safe URL
    }
    return safe;
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    // Block data:, javascript:, vbscript:, etc.
    return null;
  }

  const cleanRel = trimmed.replace(/^\.?\//, '');
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${cleanRel}`;
}

function extractHtmlAttr(tag: string, attrName: string): string | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = tag.match(regex);
  if (!match) return null;
  return decodeHtmlEntities(match[1] ?? match[2] ?? match[3] ?? '').trim();
}

function parseRefLinkDefinitions(lines: string[]): {
  filteredLines: string[];
  refLinks: Map<string, string>;
} {
  const refLinks = new Map<string, string>();
  const filteredLines: string[] = [];
  let inFenceChar: string | null = null;
  let inFenceLen = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const char = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!inFenceChar) {
        inFenceChar = char;
        inFenceLen = len;
      } else if (char === inFenceChar && len >= inFenceLen && trimmed === char.repeat(trimmed.length)) {
        inFenceChar = null;
        inFenceLen = 0;
      }
      filteredLines.push(line);
      continue;
    }

    if (!inFenceChar) {
      const defMatch = line.match(/^\s{0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/);
      if (defMatch) {
        refLinks.set(defMatch[1].trim().toLowerCase(), defMatch[2].trim());
        continue;
      }
    }

    filteredLines.push(line);
  }

  return { filteredLines, refLinks };
}

function stripInlineHtmlTags(text: string): string {
  return decodeHtmlEntities(text.replace(/<\/?[a-zA-Z][^>]*>/g, ''));
}

function scrollToReadmeAnchor(idPrefix: string, anchorSlug: string) {
  const direct = document.getElementById(`${idPrefix}-${anchorSlug}`);
  if (direct) {
    direct.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  const normalized = slugifyHeading(anchorSlug);
  const fallback = document.getElementById(`${idPrefix}-${normalized}`);
  if (fallback) {
    fallback.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderSafeImage(
  rawSrc: string,
  alt: string,
  ctx: RenderContext,
  key: string,
  widthAttr?: string | null
): React.ReactNode | null {
  const imgSrc = resolveGitHubImageSrc(rawSrc, ctx.owner, ctx.repo, ctx.branch);
  if (!imgSrc) return null;

  const badge = isBadgeImage(imgSrc, alt);
  const parsedWidth = widthAttr ? Number.parseInt(widthAttr, 10) : NaN;
  const maxWidthStyle =
    !badge && Number.isFinite(parsedWidth) && parsedWidth >= 24 && parsedWidth <= 900
      ? { maxWidth: `${parsedWidth}px` }
      : undefined;

  return (
    <img
      key={key}
      src={imgSrc}
      alt={alt || `${ctx.repo} documentation visual`}
      referrerPolicy="no-referrer"
      loading="lazy"
      style={maxWidthStyle}
      className={
        badge
          ? 'inline-block h-5 w-auto align-middle mr-1.5 my-0.5 rounded-[3px]'
          : 'inline-block max-h-[420px] max-w-full rounded-lg border border-slate-200 dark:border-slate-800 my-2 align-middle'
      }
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.display = 'none';
      }}
    />
  );
}

function renderSafeLink(
  rawHref: string,
  children: React.ReactNode,
  ctx: RenderContext,
  key: string
): React.ReactNode {
  const resolved = resolveGitHubHref(rawHref, ctx.owner, ctx.repo, ctx.branch);
  if (!resolved) {
    return <span key={key}>{children}</span>;
  }

  if (resolved.kind === 'anchor') {
    const targetSlug = resolved.href;
    return (
      <a
        key={key}
        href={`#${ctx.idPrefix}-${targetSlug}`}
        onClick={(e) => {
          e.preventDefault();
          scrollToReadmeAnchor(ctx.idPrefix, targetSlug);
        }}
        className="text-[#1D4ED8] dark:text-[#60A5FA] underline decoration-[#1D4ED8]/30 dark:decoration-[#60A5FA]/40 underline-offset-2 hover:decoration-[#1D4ED8] dark:hover:decoration-[#60A5FA] transition-colors cursor-pointer"
      >
        {children}
      </a>
    );
  }

  return (
    <a
      key={key}
      href={resolved.href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#1D4ED8] dark:text-[#60A5FA] underline decoration-[#1D4ED8]/30 dark:decoration-[#60A5FA]/40 underline-offset-2 hover:decoration-[#1D4ED8] dark:hover:decoration-[#60A5FA] transition-colors"
    >
      {children}
    </a>
  );
}

// Ordered from most specific to general:
// 1. Linked image inline: [![alt](img)](href)
// 2. Linked image ref: [![alt][imgRef]][hrefRef]
// 3. HTML linked image: <a href="..."><img ...></a>
// 4. HTML image: <img ...>
// 5. HTML link: <a href="...">label</a>
// 6. Inline image: ![alt](url)
// 7. Ref image: ![alt][ref]
// 8. Inline link: [label](url)
// 9. Ref link: [label][ref]
// 10. Double-backtick inline code: ``code``
// 11. Single-backtick inline code: `code`
// 12. Bold + italic: ***text***
// 13. Bold: **text** or __text__
// 14. Strikethrough: ~~text~~
// 15. Italic: *text* or word-bounded _text_
// 16. Bare URL autolink: https://...
const INLINE_TOKEN_REGEX =
  /\[!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[!\[([^\]]*)\]\[([^\]]+)\]\]\[([^\]]+)\]|<a\b([^>]*)>\s*(<img\b[^>]*\/?>)\s*<\/a>|<img\b([^>]*)\/?>|<a\b([^>]*)>([\s\S]*?)<\/a>|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|!\[([^\]]*)\]\[([^\]]*)\]|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\[([^\]]*)\]|``([^`]+)``|`([^`]+)`|\*\*\*([^*]+)\*\*\*|\*\*([^*]+)\*\*|(?<![\w])__([^_]+)__(?![\w])|~~([^~]+)~~|\*([^*\n]+)\*|(?<![\w])_([^_\n]+)_(?![\w])|(https?:\/\/[^\s<>()[\]"'`]+[^\s<>()[\]"'`.,;:!?])/gi;

function renderInline(
  text: string,
  ctx: RenderContext,
  keyPrefix: string,
  depth = 0
): React.ReactNode[] {
  if (depth > 4) {
    const plain = stripInlineHtmlTags(text);
    return plain ? [plain] : [];
  }

  const cleaned = text.replace(/<!--[\s\S]*?-->/g, '');
  const nodes: React.ReactNode[] = [];

  let lastIndex = 0;
  let tokenIdx = 0;

  for (const match of cleaned.matchAll(INLINE_TOKEN_REGEX)) {
    const matchIndex = match.index ?? 0;
    if (matchIndex > lastIndex) {
      const plain = stripInlineHtmlTags(cleaned.slice(lastIndex, matchIndex));
      if (plain) nodes.push(plain);
    }

    const key = `${keyPrefix}-${tokenIdx++}`;

    if (match[1] !== undefined && match[2] !== undefined && match[3] !== undefined) {
      // 1. [![alt](img)](href)
      const img = renderSafeImage(match[2], match[1], ctx, `${key}-img`);
      if (img) {
        nodes.push(renderSafeLink(match[3], img, ctx, key));
      }
    } else if (match[4] !== undefined && match[5] !== undefined && match[6] !== undefined) {
      // 2. [![alt][imgRef]][hrefRef]
      const imgUrl = ctx.refLinks.get(match[5].trim().toLowerCase());
      const hrefUrl = ctx.refLinks.get(match[6].trim().toLowerCase());
      const img = imgUrl ? renderSafeImage(imgUrl, match[4], ctx, `${key}-img`) : null;
      if (img && hrefUrl) {
        nodes.push(renderSafeLink(hrefUrl, img, ctx, key));
      } else if (img) {
        nodes.push(img);
      }
    } else if (match[7] !== undefined && match[8] !== undefined) {
      // 3. <a href="..."><img ... /></a>
      const hrefAttr = extractHtmlAttr(match[7], 'href');
      const srcAttr = extractHtmlAttr(match[8], 'src');
      const altAttr = extractHtmlAttr(match[8], 'alt') ?? '';
      const widthAttr = extractHtmlAttr(match[8], 'width');
      const img = srcAttr ? renderSafeImage(srcAttr, altAttr, ctx, `${key}-img`, widthAttr) : null;
      if (img && hrefAttr) {
        nodes.push(renderSafeLink(hrefAttr, img, ctx, key));
      } else if (img) {
        nodes.push(img);
      }
    } else if (match[9] !== undefined) {
      // 4. <img ... />
      const srcAttr = extractHtmlAttr(match[9], 'src');
      const altAttr = extractHtmlAttr(match[9], 'alt') ?? '';
      const widthAttr = extractHtmlAttr(match[9], 'width');
      if (srcAttr) {
        const img = renderSafeImage(srcAttr, altAttr, ctx, key, widthAttr);
        if (img) nodes.push(img);
      }
    } else if (match[10] !== undefined && match[11] !== undefined) {
      // 5. <a href="...">label</a>
      const hrefAttr = extractHtmlAttr(match[10], 'href');
      const labelNodes = renderInline(match[11], ctx, `${key}-lbl`, depth + 1);
      if (hrefAttr && labelNodes.length > 0) {
        nodes.push(renderSafeLink(hrefAttr, labelNodes, ctx, key));
      } else if (labelNodes.length > 0) {
        nodes.push(<span key={key}>{labelNodes}</span>);
      }
    } else if (match[12] !== undefined && match[13] !== undefined) {
      // 6. ![alt](url)
      const img = renderSafeImage(match[13], match[12], ctx, key);
      if (img) nodes.push(img);
    } else if (match[14] !== undefined && match[15] !== undefined) {
      // 7. ![alt][ref]
      const refKey = (match[15] || match[14]).trim().toLowerCase();
      const imgUrl = ctx.refLinks.get(refKey);
      if (imgUrl) {
        const img = renderSafeImage(imgUrl, match[14], ctx, key);
        if (img) nodes.push(img);
      }
    } else if (match[16] !== undefined && match[17] !== undefined) {
      // 8. [label](url)
      const labelNodes = renderInline(match[16], ctx, `${key}-lbl`, depth + 1);
      if (labelNodes.length > 0) {
        nodes.push(renderSafeLink(match[17], labelNodes, ctx, key));
      }
    } else if (match[18] !== undefined && match[19] !== undefined) {
      // 9. [label][ref]
      const refKey = (match[19] || match[18]).trim().toLowerCase();
      const hrefUrl = ctx.refLinks.get(refKey);
      if (hrefUrl) {
        const labelNodes = renderInline(match[18], ctx, `${key}-lbl`, depth + 1);
        if (labelNodes.length > 0) {
          nodes.push(renderSafeLink(hrefUrl, labelNodes, ctx, key));
        }
      } else {
        // Not a defined reference link — preserve original plain text safely
        nodes.push(stripInlineHtmlTags(match[0]));
      }
    } else if (match[20] !== undefined || match[21] !== undefined) {
      // 10/11. Inline code
      const codeText = match[20] ?? match[21];
      nodes.push(
        <code
          key={key}
          className="font-mono text-[13px] bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 px-1.5 py-0.5 rounded"
        >
          {codeText}
        </code>
      );
    } else if (match[22] !== undefined) {
      // 12. ***bold italic***
      nodes.push(
        <strong key={key} className="font-semibold italic text-[#111318] dark:text-slate-100">
          {renderInline(match[22], ctx, `${key}-bi`, depth + 1)}
        </strong>
      );
    } else if (match[23] !== undefined || match[24] !== undefined) {
      // 13. **bold** or __bold__
      const boldText = match[23] ?? match[24];
      nodes.push(
        <strong key={key} className="font-semibold text-[#111318] dark:text-slate-100">
          {renderInline(boldText, ctx, `${key}-b`, depth + 1)}
        </strong>
      );
    } else if (match[25] !== undefined) {
      // 14. ~~strikethrough~~
      nodes.push(
        <del key={key} className="line-through text-slate-500 dark:text-slate-400">
          {renderInline(match[25], ctx, `${key}-del`, depth + 1)}
        </del>
      );
    } else if (match[26] !== undefined || match[27] !== undefined) {
      // 15. *italic* or _italic_
      const italicText = match[26] ?? match[27];
      nodes.push(
        <em key={key} className="italic">
          {renderInline(italicText, ctx, `${key}-em`, depth + 1)}
        </em>
      );
    } else if (match[28] !== undefined) {
      // 16. Bare URL autolink
      nodes.push(renderSafeLink(match[28], match[28], ctx, key));
    }

    lastIndex = matchIndex + match[0].length;
  }

  if (lastIndex < cleaned.length) {
    const tail = stripInlineHtmlTags(cleaned.slice(lastIndex));
    if (tail) nodes.push(tail);
  }

  return nodes;
}

const CodeBlock = memo(function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);

  const langInfo = useMemo(() => normalizeLanguageHint(language), [language]);
  const lines = useMemo(() => code.replace(/\r\n/g, '\n').split('\n'), [code]);
  const tokenizedLines = useMemo(
    () => tokenizeCodeLines(lines, langInfo.id),
    [lines, langInfo.id]
  );
  const showLineNumbers = lines.length >= 4;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-[#0B0E14] overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620]">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 min-w-0">
          <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
            {langInfo.label}
          </span>
          {lines.length > 1 && (
            <>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="tabular-nums whitespace-nowrap">
                {lines.length} lines
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setWrapLines((prev) => !prev)}
            aria-pressed={wrapLines}
            title="Toggle line wrapping"
            className={`inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              wrapLines
                ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                : 'text-slate-500 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100'
            }`}
          >
            <WrapText className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Wrap</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto refined-scrollbar">
        <pre className="py-3.5 font-mono text-[12.5px] sm:text-[13px] leading-6">
          <code className="block">
            {tokenizedLines.map((tokens, idx) => (
              <div
                key={idx}
                className="flex hover:bg-slate-200/35 dark:hover:bg-slate-800/35 transition-colors"
              >
                {showLineNumbers && (
                  <span
                    aria-hidden="true"
                    className="select-none text-right pr-3 pl-3.5 w-11 shrink-0 text-[11px] text-slate-400 dark:text-slate-600 tabular-nums border-r border-slate-200/70 dark:border-slate-800/80"
                  >
                    {idx + 1}
                  </span>
                )}
                <span
                  className={`flex-1 min-w-0 ${showLineNumbers ? 'pl-3.5 pr-4' : 'px-4'} ${
                    wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                  }`}
                >
                  {tokens.length === 0 ? (
                    <span>&nbsp;</span>
                  ) : (
                    tokens.map((tok, tIdx) => (
                      <span key={tIdx} className={CODE_TOKEN_CLASSES[tok.type]}>
                        {tok.text}
                      </span>
                    ))
                  )}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
});

type CalloutKind = 'NOTE' | 'TIP' | 'IMPORTANT' | 'WARNING' | 'CAUTION';

const CALLOUT_STYLES: Record<
  CalloutKind,
  {
    label: string;
    container: string;
    title: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  NOTE: {
    label: 'Note',
    container:
      'border-blue-200/90 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/25 text-slate-700 dark:text-slate-300',
    title: 'text-blue-700 dark:text-blue-300',
    Icon: Info,
  },
  TIP: {
    label: 'Tip',
    container:
      'border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/25 text-slate-700 dark:text-slate-300',
    title: 'text-emerald-700 dark:text-emerald-300',
    Icon: Lightbulb,
  },
  IMPORTANT: {
    label: 'Important',
    container:
      'border-indigo-200/90 dark:border-indigo-900/70 bg-indigo-50/50 dark:bg-indigo-950/25 text-slate-700 dark:text-slate-300',
    title: 'text-indigo-700 dark:text-indigo-300',
    Icon: MessageSquareWarning,
  },
  WARNING: {
    label: 'Warning',
    container:
      'border-amber-200/90 dark:border-amber-900/70 bg-amber-50/60 dark:bg-amber-950/25 text-slate-700 dark:text-slate-300',
    title: 'text-amber-700 dark:text-amber-300',
    Icon: AlertTriangle,
  },
  CAUTION: {
    label: 'Caution',
    container:
      'border-rose-200/90 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/25 text-slate-700 dark:text-slate-300',
    title: 'text-rose-700 dark:text-rose-300',
    Icon: AlertOctagon,
  },
};

function parseTableRow(rowStr: string): string[] {
  const placeholder = '\u0000PIPE\u0000';
  return rowStr
    .trim()
    .replace(/\\\|/g, placeholder)
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.replace(new RegExp(placeholder, 'g'), '|').trim());
}

function parseTableAlignments(sepStr: string): Array<'left' | 'center' | 'right'> {
  return parseTableRow(sepStr).map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function renderHeadingBlock(
  level: number,
  rawText: string,
  ctx: RenderContext,
  key: string
): React.ReactNode | null {
  const rendered = renderInline(rawText, ctx, `${key}-in`);
  if (rendered.length === 0) return null;

  const slug = nextUniqueSlug(rawText, ctx.slugCounts);
  const headingId = `${ctx.idPrefix}-${slug}`;

  const anchorLink = (
    <a
      href={`#${headingId}`}
      aria-label={`Jump to ${stripMarkdownFormatting(rawText)}`}
      onClick={(e) => {
        e.preventDefault();
        scrollToReadmeAnchor(ctx.idPrefix, slug);
      }}
      className="opacity-0 group-hover:opacity-100 focus:opacity-100 ml-2 inline-flex items-center text-slate-400 hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-opacity align-middle"
    >
      <Link2 className="w-3.5 h-3.5" />
    </a>
  );

  if (level === 1) {
    return (
      <h1
        key={key}
        id={headingId}
        className="group scroll-mt-24 font-display text-2xl font-semibold tracking-tight text-[#111318] dark:text-slate-100 mt-6 mb-3 pb-2 border-b border-slate-200 dark:border-slate-800 first:mt-0"
      >
        {rendered}
        {anchorLink}
      </h1>
    );
  }
  if (level === 2) {
    return (
      <h2
        key={key}
        id={headingId}
        className="group scroll-mt-24 font-display text-xl font-semibold tracking-tight text-[#111318] dark:text-slate-100 mt-7 mb-2.5 pb-1.5 border-b border-slate-100 dark:border-slate-800/80"
      >
        {rendered}
        {anchorLink}
      </h2>
    );
  }
  if (level === 3) {
    return (
      <h3
        key={key}
        id={headingId}
        className="group scroll-mt-24 font-display text-base font-semibold text-[#111318] dark:text-slate-100 mt-5 mb-2"
      >
        {rendered}
        {anchorLink}
      </h3>
    );
  }
  if (level === 4) {
    return (
      <h4
        key={key}
        id={headingId}
        className="group scroll-mt-24 text-sm font-semibold text-[#111318] dark:text-slate-100 mt-4 mb-1.5"
      >
        {rendered}
        {anchorLink}
      </h4>
    );
  }
  if (level === 5) {
    return (
      <h5
        key={key}
        id={headingId}
        className="group scroll-mt-24 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mt-4 mb-1"
      >
        {rendered}
        {anchorLink}
      </h5>
    );
  }
  return (
    <h6
      key={key}
      id={headingId}
      className="group scroll-mt-24 text-xs font-medium text-slate-500 dark:text-slate-400 mt-3 mb-1"
    >
      {rendered}
      {anchorLink}
    </h6>
  );
}

interface ParsedListItem {
  indent: number;
  ordered: boolean;
  task: boolean | null;
  text: string;
}

function renderListItems(
  items: ParsedListItem[],
  ctx: RenderContext,
  keyPrefix: string
): React.ReactNode {
  if (items.length === 0) return null;
  const minIndent = Math.min(...items.map((item) => item.indent));
  const isOrdered = items[0].ordered;
  const hasTasks = items.some((item) => item.task !== null);

  const listClass = isOrdered
    ? 'my-3 list-decimal pl-5 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300'
    : hasTasks
      ? 'my-3 list-none pl-1 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300'
      : 'my-3 list-disc pl-5 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300';

  const ListTag = isOrdered ? 'ol' : 'ul';

  return (
    <ListTag key={keyPrefix} className={listClass}>
      {items.map((item, idx) => {
        const depthSteps = Math.min(3, Math.max(0, Math.floor((item.indent - minIndent) / 2)));
        const indentClass =
          depthSteps === 1 ? 'ml-5' : depthSteps === 2 ? 'ml-10' : depthSteps === 3 ? 'ml-14' : '';
        const rendered = renderInline(item.text, ctx, `${keyPrefix}-li-${idx}`);

        if (item.task !== null) {
          return (
            <li key={idx} className={`flex items-start gap-2 list-none ${indentClass}`}>
              {item.task ? (
                <CheckSquare
                  className="w-4 h-4 mt-1 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-label="Completed task"
                />
              ) : (
                <Square
                  className="w-4 h-4 mt-1 shrink-0 text-slate-400 dark:text-slate-500"
                  aria-label="Incomplete task"
                />
              )}
              <span className={item.task ? 'text-slate-600 dark:text-slate-400' : ''}>
                {rendered}
              </span>
            </li>
          );
        }

        return (
          <li key={idx} className={indentClass}>
            {rendered}
          </li>
        );
      })}
    </ListTag>
  );
}

function renderBlocks(
  rawLines: string[],
  ctx: RenderContext,
  blockKeyPrefix: string
): React.ReactNode[] {
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Skip pure HTML comment blocks
    if (trimmed.startsWith('<!--')) {
      while (i < rawLines.length && !rawLines[i].includes('-->')) {
        i += 1;
      }
      i += 1;
      continue;
    }

    // Collapsible HTML <details> block (common in GitHub READMEs)
    if (/^<details\b[^>]*>/i.test(trimmed)) {
      const detailLines: string[] = [];
      let summaryText = 'Details';
      const firstAfterOpen = trimmed.replace(/^<details\b[^>]*>/i, '').trim();
      if (firstAfterOpen) detailLines.push(firstAfterOpen);
      i += 1;
      while (i < rawLines.length && !/<\/details>/i.test(rawLines[i])) {
        detailLines.push(rawLines[i]);
        i += 1;
      }
      if (i < rawLines.length) {
        const beforeClose = rawLines[i].replace(/<\/details>[\s\S]*$/i, '').trim();
        if (beforeClose) detailLines.push(beforeClose);
        i += 1;
      }

      const joinedDetails = detailLines.join('\n');
      const summaryMatch = joinedDetails.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
      let bodyMarkdown = joinedDetails;
      if (summaryMatch) {
        summaryText = stripMarkdownFormatting(summaryMatch[1]) || 'Details';
        bodyMarkdown = joinedDetails.replace(summaryMatch[0], '');
      }

      const innerBlocks = renderBlocks(bodyMarkdown.split('\n'), ctx, `${blockKeyPrefix}-det-${i}`);
      if (innerBlocks.length > 0) {
        blocks.push(
          <details
            key={`${blockKeyPrefix}-details-${i}`}
            className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] overflow-hidden group"
          >
            <summary className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#111318] dark:text-slate-100 cursor-pointer select-none list-none hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors">
              <ChevronRight className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-90 shrink-0" />
              <span>{summaryText}</span>
            </summary>
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
              {innerBlocks}
            </div>
          </details>
        );
      }
      continue;
    }

    // Fenced code block (``` or ~~~)
    const fenceOpen = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceOpen) {
      const fenceChar = fenceOpen[1][0];
      const fenceLen = fenceOpen[1].length;
      const lang = fenceOpen[2].trim().split(/\s+/)[0] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < rawLines.length) {
        const closeCandidate = rawLines[i].trim();
        if (
          closeCandidate.length >= fenceLen &&
          closeCandidate === fenceChar.repeat(closeCandidate.length)
        ) {
          i += 1;
          break;
        }
        codeLines.push(rawLines[i]);
        i += 1;
      }
      blocks.push(
        <CodeBlock
          key={`${blockKeyPrefix}-code-${i}`}
          language={lang}
          code={codeLines.join('\n')}
        />
      );
      continue;
    }

    // ATX Headings (# through ######)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+?)(?:\s+#+)?$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const node = renderHeadingBlock(level, headingMatch[2], ctx, `${blockKeyPrefix}-h${level}-${i}`);
      if (node) blocks.push(node);
      i += 1;
      continue;
    }

    // Setext Headings (Title\n=== or Title\n---)
    if (
      i + 1 < rawLines.length &&
      !trimmed.startsWith('>') &&
      !/^[-*+]\s+/.test(trimmed) &&
      !/^\d+\.\s+/.test(trimmed) &&
      /^(={3,}|-{3,})$/.test(rawLines[i + 1].trim())
    ) {
      const level = rawLines[i + 1].trim().startsWith('=') ? 1 : 2;
      const node = renderHeadingBlock(level, trimmed, ctx, `${blockKeyPrefix}-sh${level}-${i}`);
      if (node) blocks.push(node);
      i += 2;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,}|(-\s*){3,}|(\*\s*){3,}|(_\s*){3,})$/.test(trimmed)) {
      blocks.push(
        <hr key={`${blockKeyPrefix}-hr-${i}`} className="my-6 border-slate-200 dark:border-slate-800" />
      );
      i += 1;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < rawLines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(rawLines[i + 1].trim())
    ) {
      const headers = parseTableRow(trimmed);
      const alignments = parseTableAlignments(rawLines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (i < rawLines.length && rawLines[i].trim() && rawLines[i].trim().includes('|')) {
        rows.push(parseTableRow(rawLines[i]));
        i += 1;
      }

      const alignClass = (idx: number) => {
        const align = alignments[idx] ?? 'left';
        if (align === 'center') return 'text-center';
        if (align === 'right') return 'text-right';
        return 'text-left';
      };

      blocks.push(
        <div
          key={`${blockKeyPrefix}-table-${i}`}
          className="my-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800"
        >
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800">
                {headers.map((head, hIdx) => (
                  <th
                    key={hIdx}
                    className={`px-4 py-2.5 font-semibold text-[#111318] dark:text-slate-100 text-xs ${alignClass(hIdx)}`}
                  >
                    {renderInline(head, ctx, `${blockKeyPrefix}-th-${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-[#121620]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className={`px-4 py-2.5 text-slate-600 dark:text-slate-300 text-[13px] ${alignClass(cIdx)}`}
                    >
                      {renderInline(row[cIdx] ?? '', ctx, `${blockKeyPrefix}-td-${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote & GitHub Callout Alerts (> [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION])
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('>')) {
        quoteLines.push(rawLines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }

      const firstLine = quoteLines[0]?.trim() ?? '';
      const alertMatch = firstLine.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);

      if (alertMatch) {
        const kind = alertMatch[1].toUpperCase() as CalloutKind;
        const style = CALLOUT_STYLES[kind];
        const Icon = style.Icon;
        const innerNodes = renderBlocks(quoteLines.slice(1), ctx, `${blockKeyPrefix}-alert-${i}`);
        blocks.push(
          <div
            key={`${blockKeyPrefix}-alert-${i}`}
            className={`my-4 rounded-xl border px-4 py-3 text-sm ${style.container}`}
          >
            <div className={`flex items-center gap-1.5 font-semibold text-xs uppercase tracking-wider mb-1.5 ${style.title}`}>
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{style.label}</span>
            </div>
            <div className="[&>p]:my-1.5 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0 text-sm">
              {innerNodes}
            </div>
          </div>
        );
      } else {
        const innerNodes = renderBlocks(quoteLines, ctx, `${blockKeyPrefix}-bq-${i}`);
        if (innerNodes.length > 0) {
          blocks.push(
            <blockquote
              key={`${blockKeyPrefix}-bq-${i}`}
              className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-3 text-sm text-slate-600 dark:text-slate-300 [&>p]:my-1.5 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0"
            >
              {innerNodes}
            </blockquote>
          );
        }
      }
      continue;
    }

    // Unordered, Task, or Ordered List (with nested indentation support)
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const items: ParsedListItem[] = [];
      while (i < rawLines.length) {
        const current = rawLines[i];
        const listMatch = current.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
        if (listMatch) {
          const indent = listMatch[1].replace(/\t/g, '  ').length;
          const ordered = /^\d+\.$/.test(listMatch[2]);
          let itemText = listMatch[3];
          let task: boolean | null = null;
          if (!ordered) {
            const taskMatch = itemText.match(/^\[([ xX])\]\s+(.*)$/);
            if (taskMatch) {
              task = taskMatch[1].toLowerCase() === 'x';
              itemText = taskMatch[2];
            }
          }
          items.push({ indent, ordered, task, text: itemText });
          i += 1;
        } else if (
          items.length > 0 &&
          current.trim() !== '' &&
          /^\s{2,}/.test(current) &&
          !/^\s*(`{3,}|~{3,})/.test(current)
        ) {
          // Soft continuation line inside current list item
          items[items.length - 1].text += ` ${current.trim()}`;
          i += 1;
        } else {
          break;
        }
      }
      const listEl = renderListItems(items, ctx, `${blockKeyPrefix}-list-${i}`);
      if (listEl) blocks.push(listEl);
      continue;
    }

    // Standalone HTML heading tag (e.g., <h1 align="center">Project</h1>)
    const htmlHeading = trimmed.match(/^<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>$/i);
    if (htmlHeading) {
      const level = Number.parseInt(htmlHeading[1], 10);
      const node = renderHeadingBlock(
        level,
        htmlHeading[2],
        ctx,
        `${blockKeyPrefix}-hh${level}-${i}`
      );
      if (node) blocks.push(node);
      i += 1;
      continue;
    }

    // Paragraph (also gracefully handles centered HTML badge/image paragraphs)
    const paraLines: string[] = [];
    let isCentered = /align\s*=\s*["']?center["']?/i.test(trimmed);
    while (
      i < rawLines.length &&
      rawLines[i].trim() !== '' &&
      !rawLines[i].trim().startsWith('#') &&
      !/^(`{3,}|~{3,})/.test(rawLines[i].trim()) &&
      !rawLines[i].trim().startsWith('>') &&
      !/^<details\b/i.test(rawLines[i].trim()) &&
      !/^<h[1-6]\b[^>]*>[\s\S]*<\/h[1-6]>$/i.test(rawLines[i].trim()) &&
      !/^\s*([-*+]|\d+\.)\s+/.test(rawLines[i]) &&
      !(
        rawLines[i].trim().includes('|') &&
        i + 1 < rawLines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(rawLines[i + 1].trim())
      )
    ) {
      if (i + 1 < rawLines.length && /^(={3,}|-{3,})$/.test(rawLines[i + 1].trim()) && paraLines.length > 0) {
        break;
      }
      if (/align\s*=\s*["']?center["']?/i.test(rawLines[i])) {
        isCentered = true;
      }
      paraLines.push(rawLines[i].trim());
      i += 1;
    }

    const joined = paraLines.join(' ');
    const rendered = renderInline(joined, ctx, `${blockKeyPrefix}-p-${i}`);
    if (rendered.length > 0) {
      blocks.push(
        <p
          key={`${blockKeyPrefix}-p-${i}`}
          className={`my-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300 ${
            isCentered ? 'text-center' : ''
          }`}
        >
          {rendered}
        </p>
      );
    }
  }

  return blocks;
}

const SafeMarkdown = memo(function SafeMarkdown({
  content,
  owner,
  repo,
  branch = 'main',
  idPrefix = 'readme',
}: SafeMarkdownProps) {
  const blocks = useMemo(() => {
    const normalized = content.replace(/\r\n/g, '\n').split('\n');
    const { filteredLines, refLinks } = parseRefLinkDefinitions(normalized);
    const ctx: RenderContext = {
      owner,
      repo,
      branch,
      idPrefix,
      refLinks,
      slugCounts: new Map<string, number>(),
    };
    return renderBlocks(filteredLines, ctx, 'md');
  }, [content, owner, repo, branch, idPrefix]);

  return <div className="max-w-none break-words">{blocks}</div>;
});

export default SafeMarkdown;
