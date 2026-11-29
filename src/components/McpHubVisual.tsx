import { useState } from 'react';
import { motion } from 'motion/react';

export function McpServerIcon({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mcpBgGrad" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <linearGradient id="mcpCoreGrad" x1="20" y1="20" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="55%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#mcpBgGrad)" stroke="#1E293B" strokeWidth="2" />
      <circle cx="32" cy="32" r="21" stroke="#1E293B" strokeWidth="1.5" />
      <path d="M32 11A21 21 0 0 1 53 32" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M53 32A21 21 0 0 1 32 53" stroke="#A78BFA" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M32 53A21 21 0 0 1 11 32" stroke="#FBBF24" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M11 32A21 21 0 0 1 32 11" stroke="#34D399" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="11" r="2.8" fill="#38BDF8" />
      <circle cx="53" cy="32" r="2.8" fill="#A78BFA" />
      <circle cx="32" cy="53" r="2.8" fill="#FBBF24" />
      <circle cx="11" cy="32" r="2.8" fill="#34D399" />
      <circle cx="30" cy="30" r="10.5" fill="url(#mcpCoreGrad)" stroke="#E0F2FE" strokeWidth="2" />
      <path d="M37.5 37.5L44.5 44.5" stroke="#E0F2FE" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="27.5" cy="27.5" r="2.2" fill="#FFFFFF" fillOpacity="0.85" />
    </svg>
  );
}

export type KnowledgeGroupType = 'wiki' | 'data' | 'news' | 'web';

interface KnowledgeGroup {
  type: KnowledgeGroupType;
  label: string;
  rule: string;
  sampleQuery: string;
  accentHex: string;
  chipClass: string;
  activeRowClass: string;
  labelClass: string;
  sources: string[];
}

const KNOWLEDGE_GROUPS: KnowledgeGroup[] = [
  {
    type: 'wiki',
    label: 'Wiki',
    rule: 'People, places, concepts & REST summaries',
    sampleQuery: 'Alan Turing',
    accentHex: '#38BDF8',
    chipClass: 'border-sky-500/40 bg-sky-950/60 text-sky-100',
    activeRowClass: 'border-sky-400/70 bg-sky-950/40',
    labelClass: 'text-sky-300',
    sources: ['Wikipedia'],
  },
  {
    type: 'data',
    label: 'Data',
    rule: 'Numbers, dates, relations & SPARQL',
    sampleQuery: 'population of Japan',
    accentHex: '#A78BFA',
    chipClass: 'border-violet-500/40 bg-violet-950/60 text-violet-100',
    activeRowClass: 'border-violet-400/70 bg-violet-950/40',
    labelClass: 'text-violet-300',
    sources: ['World Bank', 'Eurostat', 'Our World in Data', 'Wikidata'],
  },
  {
    type: 'news',
    label: 'News',
    rule: 'Keywords: latest, today, news, heute',
    sampleQuery: 'latest AI news',
    accentHex: '#FBBF24',
    chipClass: 'border-amber-500/40 bg-amber-950/60 text-amber-100',
    activeRowClass: 'border-amber-400/70 bg-amber-950/40',
    labelClass: 'text-amber-300',
    sources: ['Tagesschau', 'GDELT', 'Hacker News'],
  },
  {
    type: 'web',
    label: 'Web',
    rule: 'Self-hosted open web fallback',
    sampleQuery: 'Model Context Protocol',
    accentHex: '#34D399',
    chipClass: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-100',
    activeRowClass: 'border-emerald-400/70 bg-emerald-950/40',
    labelClass: 'text-emerald-300',
    sources: ['SearXNG'],
  },
];

export function McpHubVisual({
  healthy = true,
  configuredCount = 5,
  highlightedGroup,
  onTryGroupSample,
}: {
  healthy?: boolean;
  configuredCount?: number;
  highlightedGroup?: KnowledgeGroupType | null;
  onTryGroupSample?: (query: string, type: KnowledgeGroupType) => void;
}) {
  const [selectedGroup, setSelectedGroup] = useState<KnowledgeGroupType>('wiki');
  const activeType = highlightedGroup ?? selectedGroup;
  const activeMeta = KNOWLEDGE_GROUPS.find((g) => g.type === activeType) ?? KNOWLEDGE_GROUPS[0];

  function handleSelectGroup(group: KnowledgeGroup) {
    setSelectedGroup(group.type);
    if (onTryGroupSample) {
      onTryGroupSample(group.sampleQuery, group.type);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="flex h-full flex-col justify-between rounded-xl border border-slate-800 bg-slate-950 p-4 text-slate-100 sm:p-6"
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <McpServerIcon className="h-10 w-10 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-white">Search MCP</div>
            <div className="font-mono text-xs text-slate-400">
              {healthy ? 'Live router' : 'Degraded'} · {configuredCount} sources active
            </div>
          </div>
        </div>
        <span className="font-mono text-xs text-sky-400">MCP + REST</span>
      </div>

      {/* Responsive Interactive Routing Diagram */}
      <div className="my-5 flex flex-col items-stretch gap-3 sm:my-6 sm:flex-row sm:items-center sm:justify-between">
        {/* Node 1: AI Client */}
        <div className="flex items-center justify-center gap-3 rounded-lg border border-slate-800 bg-slate-900/90 px-4 py-3 sm:flex-col sm:gap-2 sm:px-3.5 sm:text-center">
          <svg
            viewBox="0 0 32 32"
            className="h-6 w-6 shrink-0 text-slate-200"
            fill="none"
            aria-hidden="true"
          >
            <rect x="5" y="6" width="22" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
            <path d="M11 26h10M16 22v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path
              d="M11 14l2.5 2L11 18M16 18h4"
              stroke="#38BDF8"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="whitespace-nowrap text-xs font-medium text-slate-200">Any AI</span>
        </div>

        {/* Arrow 1 */}
        <div className="flex justify-center" aria-hidden="true">
          <svg viewBox="0 0 16 22" className="h-5 w-4 text-blue-400 sm:hidden" fill="none">
            <path d="M8 2v16m-4.5-4.5L8 18l4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <svg viewBox="0 0 30 16" className="hidden h-4 w-6 shrink-0 text-blue-400 sm:block" fill="none">
            <path d="M2 8h24m-4.5-4.5L26 8l-4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        {/* Node 2: MCP Core Router */}
        <div className="flex items-center justify-center gap-3 rounded-lg border border-blue-500/50 bg-blue-950/50 px-4 py-3 sm:flex-col sm:gap-1.5 sm:px-3.5 sm:text-center">
          <McpServerIcon className="h-8 w-8 shrink-0" />
          <div className="text-left sm:text-center">
            <div className="whitespace-nowrap font-mono text-xs font-semibold text-white">
              /mcp · /search
            </div>
            <div className="whitespace-nowrap font-mono text-[10px] text-blue-300">
              auto-classifier
            </div>
          </div>
        </div>

        {/* Arrow 2 (colored by active knowledge group) */}
        <div className="flex justify-center" aria-hidden="true">
          <svg
            viewBox="0 0 16 22"
            className="h-5 w-4 transition-colors duration-150 sm:hidden"
            style={{ color: activeMeta.accentHex }}
            fill="none"
          >
            <path d="M8 2v16m-4.5-4.5L8 18l4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <svg
            viewBox="0 0 30 16"
            className="hidden h-4 w-6 shrink-0 transition-colors duration-150 sm:block"
            style={{ color: activeMeta.accentHex }}
            fill="none"
          >
            <path d="M2 8h24m-4.5-4.5L26 8l-4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        {/* Node 3: Clickable Color-Coded Knowledge Groups */}
        <div className="flex-1 space-y-1.5">
          {KNOWLEDGE_GROUPS.map((group) => {
            const isSelected = activeType === group.type;
            return (
              <button
                key={group.type}
                type="button"
                onClick={() => handleSelectGroup(group)}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors duration-150 ${
                  isSelected
                    ? group.activeRowClass
                    : 'border-slate-800/90 bg-slate-900/50 hover:border-slate-700'
                }`}
              >
                <span
                  className={`w-10 shrink-0 font-mono text-[11px] font-semibold uppercase tracking-wide ${group.labelClass}`}
                >
                  {group.label}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {group.sources.map((src) => (
                    <span
                      key={src}
                      className={`whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium ${group.chipClass}`}
                    >
                      {src}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Route Trace Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-[11px]">
        <div className="text-slate-300">
          <span className={`font-mono font-semibold uppercase ${activeMeta.labelClass}`}>
            {activeMeta.label}:
          </span>{' '}
          <span>{activeMeta.rule}</span>
        </div>
        <span className="font-mono text-slate-400">Click any group to test</span>
      </div>
    </motion.div>
  );
}
