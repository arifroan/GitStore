import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { toSafeExternalUrl } from '../lib/githubApi';

interface SafeMarkdownProps {
  content: string;
  owner: string;
  repo: string;
  branch?: string;
}

function resolveGitHubHref(rawUrl: string, owner: string, repo: string, branch: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return toSafeExternalUrl(trimmed);
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    // Reject javascript:, data:, vbscript:, etc.
    return null;
  }
  const cleanRel = trimmed.replace(/^\.?\//, '');
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${encodeURIComponent(branch)}/${cleanRel}`;
}

function resolveGitHubImageSrc(rawUrl: string, owner: string, repo: string, branch: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return toSafeExternalUrl(trimmed);
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return null;
  }
  const cleanRel = trimmed.replace(/^\.?\//, '');
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${cleanRel}`;
}

function stripInlineHtmlTags(text: string): string {
  // Remove raw HTML tags from GitHub READMEs safely so only clean readable text remains
  return text.replace(/<\/?[a-zA-Z][^>]*>/g, '').trim();
}

function renderInline(
  text: string,
  owner: string,
  repo: string,
  branch: string,
  keyPrefix: string
): React.ReactNode[] {
  const cleaned = text.replace(/<!--[\s\S]*?-->/g, '');
  const nodes: React.ReactNode[] = [];
  // Matches: images ![alt](url), links [label](url), inline code `code`, bold **text**, italic *text*
  const tokenRegex =
    /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const plain = stripInlineHtmlTags(cleaned.slice(lastIndex, match.index));
      if (plain) nodes.push(plain);
    }

    const key = `${keyPrefix}-${tokenIdx++}`;
    if (match[1] !== undefined && match[2] !== undefined) {
      const imgSrc = resolveGitHubImageSrc(match[2], owner, repo, branch);
      const alt = match[1] || `${repo} visual`;
      if (imgSrc) {
        nodes.push(
          <img
            key={key}
            src={imgSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="inline-block max-h-96 max-w-full rounded-lg border border-slate-200 dark:border-slate-800 my-2 align-middle"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        );
      }
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const href = resolveGitHubHref(match[4], owner, repo, branch);
      const label = stripInlineHtmlTags(match[3]);
      if (href && label) {
        nodes.push(
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1D4ED8] dark:text-[#60A5FA] underline decoration-[#1D4ED8]/30 dark:decoration-[#60A5FA]/40 underline-offset-2 hover:decoration-[#1D4ED8] dark:hover:decoration-[#60A5FA] transition-colors"
          >
            {label}
          </a>
        );
      } else if (label) {
        nodes.push(<span key={key}>{label}</span>);
      }
    } else if (match[5] !== undefined) {
      nodes.push(
        <code
          key={key}
          className="font-mono text-[13px] bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-1.5 py-0.5 rounded"
        >
          {match[5]}
        </code>
      );
    } else if (match[6] !== undefined) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#111318] dark:text-slate-100">
          {stripInlineHtmlTags(match[6])}
        </strong>
      );
    } else if (match[7] !== undefined) {
      nodes.push(
        <em key={key} className="italic">
          {stripInlineHtmlTags(match[7])}
        </em>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    const tail = stripInlineHtmlTags(cleaned.slice(lastIndex));
    if (tail) nodes.push(tail);
  }

  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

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
    <div className="my-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0B0E14] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121620]">
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto font-mono text-[13px] leading-relaxed text-[#111318] dark:text-slate-200">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function SafeMarkdown({
  content,
  owner,
  repo,
  branch = 'main',
}: SafeMarkdownProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Skip pure HTML comment blocks
    if (trimmed.startsWith('<!--')) {
      while (i < lines.length && !lines[i].includes('-->')) {
        i += 1;
      }
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(<CodeBlock key={`code-${i}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].replace(/\s+#+$/, '');
      const rendered = renderInline(text, owner, repo, branch, `h-${i}`);
      if (rendered.length > 0) {
        if (level === 1) {
          blocks.push(
            <h1
              key={`h1-${i}`}
              className="font-display text-2xl font-semibold tracking-tight text-[#111318] dark:text-slate-100 mt-6 mb-3 pb-2 border-b border-slate-200 dark:border-slate-800 first:mt-0"
            >
              {rendered}
            </h1>
          );
        } else if (level === 2) {
          blocks.push(
            <h2
              key={`h2-${i}`}
              className="font-display text-xl font-semibold tracking-tight text-[#111318] dark:text-slate-100 mt-7 mb-2.5 pb-1.5 border-b border-slate-100 dark:border-slate-800/80"
            >
              {rendered}
            </h2>
          );
        } else if (level === 3) {
          blocks.push(
            <h3
              key={`h3-${i}`}
              className="font-display text-base font-semibold text-[#111318] dark:text-slate-100 mt-5 mb-2"
            >
              {rendered}
            </h3>
          );
        } else {
          blocks.push(
            <h4 key={`h4-${i}`} className="text-sm font-semibold text-[#111318] dark:text-slate-100 mt-4 mb-1.5">
              {rendered}
            </h4>
          );
        }
      }
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-6 border-slate-200 dark:border-slate-800" />);
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const parseRow = (rowStr: string) =>
        rowStr
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div key={`table-${i}`} className="my-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-[#F8F9FB] dark:bg-[#0E121B] border-b border-slate-200 dark:border-slate-800">
                {headers.map((head, hIdx) => (
                  <th key={hIdx} className="px-4 py-2.5 font-semibold text-[#111318] dark:text-slate-100 text-xs">
                    {renderInline(head, owner, repo, branch, `th-${i}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-[#121620]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 text-slate-600 dark:text-slate-300 text-[13px]">
                      {renderInline(row[cIdx] ?? '', owner, repo, branch, `td-${i}-${rIdx}-${cIdx}`)}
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

    // Blockquote (styled cleanly with subtle all-around hairline & surface tint, no thick left bar)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const rendered = renderInline(quoteLines.join(' '), owner, repo, branch, `bq-${i}`);
      if (rendered.length > 0) {
        blocks.push(
          <blockquote
            key={`bq-${i}`}
            className="my-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0E121B] px-4 py-3 text-sm text-slate-600 dark:text-slate-300"
          >
            {rendered}
          </blockquote>
        );
      }
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-3 list-disc pl-5 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, owner, repo, branch, `li-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-3 list-decimal pl-5 space-y-1.5 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, owner, repo, branch, `oli-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Standalone HTML lines (often badge rows or centered logos in GitHub READMEs) — skip empty stripped output
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }

    const joined = paraLines.join(' ');
    const rendered = renderInline(joined, owner, repo, branch, `p-${i}`);
    if (rendered.length > 0) {
      blocks.push(
        <p key={`p-${i}`} className="my-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
          {rendered}
        </p>
      );
    }
  }

  return <div className="max-w-none">{blocks}</div>;
}
