import {
  ArrowUpRight,
  Bot,
  Container,
  Cpu,
  Database,
  Gamepad2,
  Layers,
  Server,
  Smartphone,
  Terminal,
  Workflow,
} from 'lucide-react';
import { TOPIC_HUBS } from '../data/topicHubs';
import type { TopicHub } from '../types/store';

interface TopicHubsStripProps {
  activeHubId: string | null;
  onSelectHub: (hub: TopicHub) => void;
}

function HubIcon({ icon }: { icon: TopicHub['icon'] }) {
  const cls = 'w-4 h-4 stroke-[1.75]';
  switch (icon) {
    case 'bot':
      return <Bot className={cls} />;
    case 'terminal':
      return <Terminal className={cls} />;
    case 'server':
      return <Server className={cls} />;
    case 'cpu':
      return <Cpu className={cls} />;
    case 'layers':
      return <Layers className={cls} />;
    case 'container':
      return <Container className={cls} />;
    case 'smartphone':
      return <Smartphone className={cls} />;
    case 'gamepad':
      return <Gamepad2 className={cls} />;
    case 'database':
      return <Database className={cls} />;
    case 'workflow':
      return <Workflow className={cls} />;
  }
}

export default function TopicHubsStrip({
  activeHubId,
  onSelectHub,
}: TopicHubsStripProps) {
  return (
    <section
      id="hubs"
      aria-label="Curated tech stack and topic hubs"
      className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white dark:bg-[#0E121B]"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#111318] dark:text-slate-100">
              Curated Stack &amp; Topic Hubs
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Jump straight into live GitHub collections filtered by ecosystem, language, and star threshold.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {TOPIC_HUBS.length} developer tracks
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {TOPIC_HUBS.map((hub) => {
            const isActive = activeHubId === hub.id;
            return (
              <button
                key={hub.id}
                type="button"
                onClick={() => onSelectHub(hub)}
                className={`group text-left rounded-xl border p-4 transition-all duration-150 cursor-pointer flex flex-col justify-between ${
                  isActive
                    ? 'border-[#1D4ED8] dark:border-[#60A5FA] bg-[#1D4ED8]/[0.04] dark:bg-[#3B82F6]/10'
                    : 'border-slate-200/90 dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#121620] hover:border-slate-300 dark:hover:border-slate-700 hover:-translate-y-0.5'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition-colors ${
                        isActive
                          ? 'border-[#1D4ED8]/30 bg-[#1D4ED8] text-white dark:border-[#60A5FA]/40 dark:bg-[#2563EB]'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E121B] text-[#111318] dark:text-slate-200 group-hover:border-[#1D4ED8]/40 dark:group-hover:border-[#60A5FA]/40 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA]'
                      }`}
                    >
                      <HubIcon icon={hub.icon} />
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors shrink-0" />
                  </div>

                  <h3 className="mt-3 font-display text-sm sm:text-[15px] font-semibold text-[#111318] dark:text-slate-100 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
                    {hub.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                    {hub.subtitle}
                  </p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800/80 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                  {hub.meta}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
