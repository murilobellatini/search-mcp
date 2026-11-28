import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Pause,
  Play,
  Presentation,
  RotateCcw,
} from 'lucide-react';
import { OwnerTabBanner } from './OwnerTabBanner.tsx';

const USP_HEADLINE = 'Zero API keys. Zero HTML scraping.';
const USP_FIRST_LINER =
  'Zero API keys. Zero HTML scraping. The only open-source search router that routes AI queries straight to official public JSON APIs.';

interface CompetitorRow {
  provider: string;
  keyRequired: string;
  howItWorks: string;
  freeTier: string;
  whyUseUs: string;
  highlight?: boolean;
}

const COMPETITOR_BENCHMARKS: CompetitorRow[] = [
  {
    provider: 'Search MCP (Ours)',
    keyRequired: 'No',
    howItWorks: 'Official JSON APIs (routed)',
    freeTier: 'Unlimited public ($0)',
    whyUseUs: 'No keys, no scraping, MCP + OpenAPI.',
    highlight: true,
  },
  {
    provider: 'DDG Scrapers (better-web-search-mcp)',
    keyRequired: 'No',
    howItWorks: 'Unofficial HTML scraping',
    freeTier: 'Free (unstable)',
    whyUseUs: 'Scrapers break & hit CAPTCHAs.',
  },
  {
    provider: 'Tavily AI',
    keyRequired: 'Yes',
    howItWorks: 'Commercial REST / MCP',
    freeTier: '1,000 credits / mo',
    whyUseUs: 'Key-gated + paid credits after cap.',
  },
  {
    provider: 'Brave Search API',
    keyRequired: 'Yes + Card',
    howItWorks: 'Commercial search index',
    freeTier: '$5/mo (~1,000 reqs)',
    whyUseUs: 'Requires a credit card on file.',
  },
  {
    provider: 'Exa',
    keyRequired: 'Yes',
    howItWorks: 'Commercial neural index',
    freeTier: '$10/mo (~2,500 reqs)',
    whyUseUs: 'Key-gated + $4-$15 per 1k calls.',
  },
  {
    provider: 'Serper API',
    keyRequired: 'Yes',
    howItWorks: 'Paid Google SERP proxy',
    freeTier: '2,500 one-time',
    whyUseUs: 'One-time trial, then paid.',
  },
];

interface PitchSlide {
  number: string;
  kicker: string;
  title: string;
  cards: Array<{ title: string; copy: string }>;
  sayOutLoud: string;
}

const SLIDES: PitchSlide[] = [
  {
    number: '01',
    kicker: 'The USP',
    title: 'Zero API keys. Zero HTML scraping.',
    cards: [
      {
        title: 'Paid APIs',
        copy: 'Require keys, cards, or credit caps.',
      },
      {
        title: 'Free Scrapers',
        copy: 'Scrape HTML pages that break & CAPTCHA.',
      },
      {
        title: 'Search MCP',
        copy: 'Routes straight to official JSON APIs.',
      },
    ],
    sayOutLoud: USP_FIRST_LINER,
  },
  {
    number: '02',
    kicker: 'Smart Routing',
    title: 'Right free source for every query.',
    cards: [
      {
        title: 'News',
        copy: 'GDELT · Hacker News · Tagesschau.',
      },
      {
        title: 'Data',
        copy: 'Wikidata facts, numbers & SPARQL.',
      },
      {
        title: 'Wiki & Web',
        copy: 'Wikipedia + optional SearXNG.',
      },
    ],
    sayOutLoud:
      'Every query routes to the best official public source and returns one clean 5-field JSON shape.',
  },
  {
    number: '03',
    kicker: 'Built for AI',
    title: 'Fast answers that never stall.',
    cards: [
      {
        title: '5s Cutoff',
        copy: 'Skips slow sources automatically.',
      },
      {
        title: 'TTL Cache',
        copy: 'Repeat lookups return in milliseconds.',
      },
      {
        title: 'Clean Snippets',
        copy: 'Strips HTML to save AI tokens.',
      },
    ],
    sayOutLoud:
      '5-second timeouts, memory caching, and stripped snippets keep your AI fast and low-cost.',
  },
  {
    number: '04',
    kicker: 'Ready Anywhere',
    title: 'One link. Any AI. Cloud or Pi.',
    cards: [
      {
        title: 'Open Standards',
        copy: 'MCP, SSE, and OpenAPI Swagger.',
      },
      {
        title: 'Bot Shield',
        copy: 'Rate limits + optional Bearer tokens.',
      },
      {
        title: 'MIT Open Source',
        copy: 'Run on Google Cloud Run, Docker, or Pi.',
      },
    ],
    sayOutLoud:
      'Plug it into Claude, Cursor, or Replit in 60 seconds—on Google Cloud or your own Raspberry Pi.',
  },
];

const SLIDE_DURATION_MS = 5000;

function buildSimpleNotebook(origin: string): string {
  const nb = {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: {
      kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
      language_info: { name: 'python', version: '3.11.0' },
    },
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: [
          '# Search MCP — USP & Quick Test\n',
          '\n',
          `**${USP_FIRST_LINER}**\n`,
          '\n',
          `Author: **Murilo Bellatini** · Host: \`${origin}\``,
        ],
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: [
          'import requests\n',
          `BASE_URL = "${origin}"\n`,
          'for q in ["Alan Turing", "population of Japan", "latest AI news"]:\n',
          '    hits = requests.get(f"{BASE_URL}/search", params={"q": q}, timeout=15).json()\n',
          '    top = hits[0] if hits else {}\n',
          '    print(q, "->", top.get("source"), "|", top.get("title"))\n',
        ],
      },
    ],
  };
  return JSON.stringify(nb, null, 2);
}

function buildOnePagePitchMarkdown(origin: string): string {
  const lines: string[] = [
    '# Search MCP — Pitch & USP',
    '',
    `> **${USP_FIRST_LINER}**`,
    '',
    `By **Murilo Bellatini** · Host: \`${origin}\``,
    '',
  ];

  for (const slide of SLIDES) {
    lines.push(`## ${slide.number}. ${slide.title}`);
    for (const c of slide.cards) {
      lines.push(`- **${c.title}**: ${c.copy}`);
    }
    lines.push(`- *Line:* ${slide.sayOutLoud}`);
    lines.push('');
  }

  return lines.join('\n');
}

interface ArchitectureDeckProps {
  isHostLocked?: boolean;
  onEnableLock?: () => void;
}

export function ArchitectureDeck({
  isHostLocked = false,
  onEnableLock,
}: ArchitectureDeckProps) {
  const [viewMode, setViewMode] = useState<'presentation' | 'benchmarks' | 'notebook'>(
    'presentation'
  );
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8000';
  const currentSlide = SLIDES[slideIndex];

  useEffect(() => {
    if (!isPlaying || viewMode !== 'presentation') return;
    if (slideIndex >= SLIDES.length - 1) {
      const endTimer = window.setTimeout(() => setIsPlaying(false), SLIDE_DURATION_MS);
      return () => window.clearTimeout(endTimer);
    }
    const timer = window.setTimeout(() => {
      setSlideIndex((prev) => Math.min(SLIDES.length - 1, prev + 1));
    }, SLIDE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [isPlaying, slideIndex, viewMode]);

  useEffect(() => {
    if (viewMode !== 'presentation') return;
    function handleKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowRight') {
        setIsPlaying(false);
        setSlideIndex((prev) => Math.min(SLIDES.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft') {
        setIsPlaying(false);
        setSlideIndex((prev) => Math.max(0, prev - 1));
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [viewMode]);

  function togglePlayPause() {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (slideIndex >= SLIDES.length - 1) {
      setSlideIndex(0);
    }
    setIsPlaying(true);
  }

  function downloadFile(content: string, filename: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function copyText(text: string, id: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <OwnerTabBanner
        tabName="Pitch & Deck"
        reason="Personal pitch notes & competitor teardown for owner prep. Delete and scrub from git history before publishing."
        filesToRemove={['src/components/ArchitectureDeck.tsx', 'src/components/OwnerTabBanner.tsx']}
        isHostLocked={isHostLocked}
        onEnableLock={onEnableLock}
      />

      {/* USP First-Liner Callout */}
      <section className="rounded-xl border border-blue-200 bg-blue-50/70 p-6 dark:border-blue-900/70 dark:bg-blue-950/30">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Verified USP · First Liner
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {USP_HEADLINE}
            </h1>
            <p className="max-w-2xl text-sm text-slate-700 dark:text-slate-300">
              {USP_FIRST_LINER}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void copyText(USP_FIRST_LINER, 'usp-line')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              {copiedId === 'usp-line' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedId === 'usp-line' ? 'Copied First Liner' : 'Copy First Liner'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  buildSimpleNotebook(origin),
                  'search-mcp-overview.ipynb',
                  'application/x-ipynb+json;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.ipynb</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(
                  buildOnePagePitchMarkdown(origin),
                  'SEARCH_MCP_PITCH.md',
                  'text/markdown;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.md</span>
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-blue-200/70 pt-4 dark:border-blue-900/50">
          <div
            role="tablist"
            aria-label="Presentation format"
            className="theme-surface-muted inline-flex items-center gap-1 rounded-lg border border-slate-200 p-1 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'presentation'}
              onClick={() => setViewMode('presentation')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'presentation'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Presentation className="h-3.5 w-3.5" />
              <span>Deck ({SLIDES.length} Slides)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'benchmarks'}
              onClick={() => setViewMode('benchmarks')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'benchmarks'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <span>Market Reality Check</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'notebook'}
              onClick={() => setViewMode('notebook')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'notebook'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>30-Sec Sheet</span>
            </button>
          </div>

          {viewMode === 'presentation' && (
            <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
              {isPlaying ? 'Playing · 5s/slide' : 'Paused'}
            </span>
          )}
        </div>
      </section>

      {/* Mode 1: Ultra-Short 4-Slide Supporting Deck */}
      {viewMode === 'presentation' && (
        <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="theme-surface-muted flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={togglePlayPause}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{isPlaying ? 'Pause Walkthrough' : 'Play Walkthrough'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setSlideIndex(0);
                }}
                aria-label="Restart presentation"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setSlideIndex((prev) => Math.max(0, prev - 1));
                }}
                disabled={slideIndex === 0}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <span className="px-2 font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                {slideIndex + 1} / {SLIDES.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setSlideIndex((prev) => Math.min(SLIDES.length - 1, prev + 1));
                }}
                disabled={slideIndex === SLIDES.length - 1}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${((slideIndex + 1) / SLIDES.length) * 100}%` }}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <aside className="theme-surface-muted border-b border-slate-200 dark:border-slate-800 lg:col-span-4 lg:border-b-0 lg:border-r">
              <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                {SLIDES.map((s, idx) => {
                  const active = idx === slideIndex;
                  return (
                    <li key={s.number}>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setSlideIndex(idx);
                        }}
                        className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                          active
                            ? 'bg-blue-50/90 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                            : 'text-slate-700 hover:bg-slate-100/70 dark:text-slate-300 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span className="font-mono text-xs font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                          {s.number}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {s.kicker}
                          </div>
                          <div className="truncate text-xs font-semibold">{s.title}</div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-8">
              <div className="space-y-5">
                <div>
                  <div className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {currentSlide.number} · {currentSlide.kicker}
                  </div>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    {currentSlide.title}
                  </h2>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {currentSlide.cards.map((card) => (
                    <div
                      key={card.title}
                      className="theme-surface-muted rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {card.title}
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                        {card.copy}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium text-slate-900 dark:border-slate-800 dark:text-slate-100">
                <span>&ldquo;{currentSlide.sayOutLoud}&rdquo;</span>
                <button
                  type="button"
                  onClick={() => void copyText(currentSlide.sayOutLoud, currentSlide.number)}
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  {copiedId === currentSlide.number ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedId === currentSlide.number ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Mode 2: Market Reality Check */}
      {viewMode === 'benchmarks' && (
        <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Market Reality Check: Why &ldquo;Zero API Keys + Zero Scraping&rdquo; Wins
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Other zero-key MCPs (like DuckDuckGo wrappers) exist, but they scrape HTML. Search MCP is unique by routing directly to official public JSON APIs with zero keys.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr className="h-9">
                  <th className="px-6 font-medium">Option</th>
                  <th className="px-4 font-medium">API Key?</th>
                  <th className="px-4 font-medium">Method</th>
                  <th className="px-4 font-medium">Free Tier</th>
                  <th className="px-6 font-medium">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {COMPETITOR_BENCHMARKS.map((row) => (
                  <tr
                    key={row.provider}
                    className={
                      row.highlight
                        ? 'bg-blue-50/60 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }
                  >
                    <td className="px-6 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {row.provider}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                      {row.keyRequired}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                      {row.howItWorks}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {row.freeTier}
                    </td>
                    <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                      {row.whyUseUs}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Mode 3: 30-Second Cheat Sheet */}
      {viewMode === 'notebook' && (
        <section className="theme-surface space-y-3 rounded-xl border border-slate-200 p-6 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            30-Second Pitch Sheet
          </h2>
          {SLIDES.map((s) => (
            <div
              key={s.number}
              className="theme-surface-muted flex flex-col gap-1 rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {s.number}. {s.title}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300">{s.sayOutLoud}</div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
