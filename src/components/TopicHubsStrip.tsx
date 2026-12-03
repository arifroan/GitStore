import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  ChevronLeft,
  ChevronRight,
  Compass,
  Container,
  Cpu,
  Database,
  Gamepad2,
  Layers,
  Server,
  Smartphone,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';
import { TOPIC_HUBS } from '../data/topicHubs';
import type { TopicHub } from '../types/store';

type HubDomainFilter = 'all' | 'ai-data' | 'systems-infra' | 'apps-web';

interface TopicHubsStripProps {
  activeHubId: string | null;
  onSelectHub: (hub: TopicHub) => void;
  onOpenStackFinder?: () => void;
  onClose?: () => void;
  variant?: 'section' | 'panel';
}

const HUB_DOMAIN_MAP: Record<string, Exclude<HubDomainFilter, 'all'>> = {
  'ai-agents': 'ai-data',
  'local-llms': 'ai-data',
  'data-engineering': 'ai-data',
  'rust-cli': 'systems-infra',
  'self-hosted': 'systems-infra',
  'devops-infra': 'systems-infra',
  'web-frameworks': 'apps-web',
  'mobile-cross': 'apps-web',
  'gamedev-3d': 'apps-web',
  'workflow-automation': 'apps-web',
};

const DOMAIN_TABS: { id: HubDomainFilter; label: string }[] = [
  { id: 'all', label: 'All Tracks' },
  { id: 'ai-data', label: 'AI & Data' },
  { id: 'systems-infra', label: 'Systems & Infra' },
  { id: 'apps-web', label: 'Apps & Web' },
];

function HubIcon({ icon }: { icon: TopicHub['icon'] }) {
  const cls = 'w-4 h-4 stroke-[1.75]';
  switch (icon) {
    case 'bot':
      return <Bot className={cls} aria-hidden="true" />;
    case 'terminal':
      return <Terminal className={cls} aria-hidden="true" />;
    case 'server':
      return <Server className={cls} aria-hidden="true" />;
    case 'cpu':
      return <Cpu className={cls} aria-hidden="true" />;
    case 'layers':
      return <Layers className={cls} aria-hidden="true" />;
    case 'container':
      return <Container className={cls} aria-hidden="true" />;
    case 'smartphone':
      return <Smartphone className={cls} aria-hidden="true" />;
    case 'gamepad':
      return <Gamepad2 className={cls} aria-hidden="true" />;
    case 'database':
      return <Database className={cls} aria-hidden="true" />;
    case 'workflow':
      return <Workflow className={cls} aria-hidden="true" />;
  }
}

export default function TopicHubsStrip({
  activeHubId,
  onSelectHub,
  onOpenStackFinder,
  onClose,
  variant = 'section',
}: TopicHubsStripProps) {
  const [domainFilter, setDomainFilter] = useState<HubDomainFilter>('all');
  const railRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const indexedHubs = useMemo(
    () =>
      TOPIC_HUBS.map((hub, idx) => ({
        hub,
        indexLabel: String(idx + 1).padStart(2, '0'),
        domain: HUB_DOMAIN_MAP[hub.id] ?? 'apps-web',
      })),
    []
  );

  const visibleHubs = useMemo(() => {
    if (domainFilter === 'all') return indexedHubs;
    return indexedHubs.filter((item) => item.domain === domainFilter);
  }, [domainFilter, indexedHubs]);

  const counts = useMemo(() => {
    const map: Record<HubDomainFilter, number> = {
      all: indexedHubs.length,
      'ai-data': 0,
      'systems-infra': 0,
      'apps-web': 0,
    };
    for (const item of indexedHubs) {
      map[item.domain] += 1;
    }
    return map;
  }, [indexedHubs]);

  const syncScrollState = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    el.scrollTo({ left: 0, behavior: 'auto' });
    const rafId = window.requestAnimationFrame(syncScrollState);
    window.addEventListener('resize', syncScrollState);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncScrollState);
    };
  }, [domainFilter, syncScrollState]);

  const scrollRailBy = (direction: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    const step = Math.max(296, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const isPanel = variant === 'panel';

  return (
    <section
      id="hubs"
      aria-label="Curated tech stack and topic hubs"
      className="border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F8F9FB] dark:bg-[#0B0E14]"
    >
      <div
        className={`max-w-[1280px] 2xl:max-w-[1440px] mx-auto px-4 sm:px-6 ${
          isPanel ? 'py-5 sm:py-6' : 'py-8 sm:py-10'
        }`}
      >
        {/* Compact Editorial Header + Filter Tabs + Rail Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span className="text-[#1D4ED8] dark:text-[#60A5FA] font-sans font-medium">
                Curated Tracks
              </span>
              <span aria-hidden="true">·</span>
              <span>{TOPIC_HUBS.length} live GitHub indexes</span>
            </div>
            <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111318] dark:text-slate-100 text-balance">
              Curated Stack &amp; Topic Hubs
            </h2>
          </div>

          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5 shrink-0">
            <div
              role="tablist"
              aria-label="Filter topic hubs by engineering domain"
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#ECEFF4] dark:bg-[#161B26] max-w-full overflow-x-auto refined-scrollbar"
            >
              {DOMAIN_TABS.map((tab) => {
                const selected = domainFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setDomainFilter(tab.id)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] ${
                      selected
                        ? 'bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#111318] dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 font-mono text-[11px] opacity-65 tabular-nums">
                      {counts[tab.id]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Subtle Desktop Rail Scroll Controls */}
            <div className="hidden sm:inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => scrollRailBy(-1)}
                disabled={!canScrollLeft}
                aria-label="Scroll topic hubs left"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#111318] dark:hover:text-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollRailBy(1)}
                disabled={!canScrollRight}
                aria-label="Scroll topic hubs right"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:text-[#111318] dark:hover:text-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors duration-150 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close topic hubs"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#121620] text-slate-500 hover:text-[#111318] dark:text-slate-400 dark:hover:text-slate-100 hover:border-slate-300 dark:hover:border-slate-700 transition-colors duration-150 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Snap Rail with Subtle Edge Fades & Refined Scrollbar */}
        <div className="relative mt-4">
          {canScrollLeft && (
            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:block absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r from-[#F8F9FB] dark:from-[#0B0E14] to-transparent"
            />
          )}
          {canScrollRight && (
            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:block absolute inset-y-0 right-0 w-10 z-10 bg-gradient-to-l from-[#F8F9FB] dark:from-[#0B0E14] to-transparent"
            />
          )}

          <div
            ref={railRef}
            onScroll={syncScrollState}
            className="flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory pt-1 pb-3.5 -mx-0.5 px-0.5 refined-scrollbar"
          >
            {visibleHubs.map(({ hub, indexLabel }) => {
              const isActive = activeHubId === hub.id;
              return (
                <button
                  key={hub.id}
                  type="button"
                  onClick={() => onSelectHub(hub)}
                  className={`group relative w-[268px] sm:w-[288px] shrink-0 snap-start text-left rounded-xl border px-4 py-4 transition-all duration-150 ease-out cursor-pointer flex flex-col justify-between overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA] ${
                    isActive
                      ? 'border-[#1D4ED8]/60 dark:border-[#60A5FA]/60 bg-[#1D4ED8]/[0.04] dark:bg-[#2563EB]/[0.10]'
                      : 'border-slate-200/90 dark:border-slate-800/90 bg-white dark:bg-[#10141E] hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-[0_8px_22px_-12px_rgba(15,23,42,0.16)] dark:hover:shadow-[0_10px_24px_-12px_rgba(0,0,0,0.55)]'
                  }`}
                >
                  {/* Delicate Top Hairline Highlight on Hover / Active */}
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-[#1D4ED8] dark:bg-[#60A5FA] transition-opacity duration-150 ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                    }`}
                  />

                  <div>
                    {/* Top Meta Bar: Unboxed Icon + Index / Active Label + Arrow */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`transition-colors duration-150 ${
                            isActive
                              ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                              : 'text-slate-500 dark:text-slate-400 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA]'
                          }`}
                        >
                          <HubIcon icon={hub.icon} />
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                          {indexLabel}
                        </span>
                        {isActive && (
                          <span className="font-mono text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                            · Active
                          </span>
                        )}
                      </div>

                      <ArrowUpRight
                        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                          isActive
                            ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'text-slate-400 dark:text-slate-500 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5'
                        }`}
                        aria-hidden="true"
                      />
                    </div>

                    {/* Title & Concise Summary */}
                    <h3
                      className={`mt-3 font-display text-[15px] font-semibold tracking-tight truncate transition-colors duration-150 ${
                        isActive
                          ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                          : 'text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA]'
                      }`}
                    >
                      {hub.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                      {hub.subtitle}
                    </p>
                  </div>

                  {/* Quiet Unboxed Footer Metadata */}
                  <div className="mt-3.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {hub.meta}
                  </div>
                </button>
              );
            })}

            {onOpenStackFinder && (
              <button
                type="button"
                onClick={onOpenStackFinder}
                className="group relative w-[248px] sm:w-[264px] shrink-0 snap-start text-left rounded-xl border border-dashed border-slate-300/90 dark:border-slate-700/80 bg-white/60 dark:bg-[#10141E]/60 hover:bg-white dark:hover:bg-[#121724] hover:border-[#1D4ED8]/50 dark:hover:border-[#60A5FA]/50 hover:-translate-y-0.5 px-4 py-4 transition-all duration-150 ease-out cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] dark:focus-visible:ring-[#60A5FA]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Compass
                      className="w-4 h-4 stroke-[1.75] text-[#1D4ED8] dark:text-[#60A5FA]"
                      aria-hidden="true"
                    />
                    <ArrowUpRight
                      className="w-4 h-4 shrink-0 text-slate-400 dark:text-slate-500 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-150"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="mt-3 font-display text-[15px] font-semibold tracking-tight text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors duration-150">
                    Custom Stack Finder
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                    Match open-source software to your exact workflow, language, and OS.
                  </p>
                </div>
                <div className="mt-3.5 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 font-mono text-[11px] text-[#1D4ED8] dark:text-[#60A5FA]">
                  Launch guided finder
                </div>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
