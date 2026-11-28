export function McpServerIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" fill="#0F172A" />
      <circle
        cx="32"
        cy="32"
        r="19"
        stroke="#334155"
        strokeWidth="2"
        strokeDasharray="4 4"
      />
      <circle cx="32" cy="13" r="4" fill="#38BDF8" />
      <circle cx="48.5" cy="41.5" r="4" fill="#38BDF8" />
      <circle cx="15.5" cy="41.5" r="4" fill="#38BDF8" />
      <path
        d="M32 17V25M45 39.5L38.5 35.8M19 39.5L25.5 35.8"
        stroke="#60A5FA"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle
        cx="32"
        cy="32"
        r="8.5"
        fill="#2563EB"
        stroke="#EFF6FF"
        strokeWidth="2.2"
      />
      <path
        d="M37.5 37.5L43 43"
        stroke="#EFF6FF"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function McpHubVisual({
  healthy = true,
  configuredCount = 5,
}: {
  healthy?: boolean;
  configuredCount?: number;
}) {
  const sources = [
    { label: 'Wikipedia', route: 'wiki' },
    { label: 'Wikidata', route: 'data' },
    { label: 'Tagesschau', route: 'news' },
    { label: 'GDELT', route: 'news' },
    { label: 'Hacker News', route: 'news' },
    { label: 'SearXNG', route: 'web' },
  ];

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-950 p-6 text-slate-100">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <McpServerIcon className="h-9 w-9 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-white">MCP Search Hub</div>
            <div className="font-mono text-xs text-slate-400">
              {healthy ? 'Ready' : 'Degraded'} · {configuredCount} active sources
            </div>
          </div>
        </div>
        <span className="font-mono text-xs text-sky-400">JSON-RPC + REST</span>
      </div>

      <div className="my-6 flex items-center justify-between gap-3">
        {/* Left: AI Client */}
        <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-4 py-3 text-center">
          <svg viewBox="0 0 32 32" className="h-6 w-6 text-slate-200" fill="none" aria-hidden="true">
            <rect x="5" y="6" width="22" height="16" rx="3" stroke="currentColor" strokeWidth="1.8" />
            <path d="M11 26h10M16 22v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M11 14l2.5 2L11 18M16 18h4" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-xs font-medium text-slate-200 whitespace-nowrap">Any AI</span>
        </div>

        {/* Connector 1 */}
        <svg viewBox="0 0 48 16" className="h-4 w-10 shrink-0 text-blue-500" fill="none" aria-hidden="true">
          <path d="M2 8h40m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        {/* Center: MCP Server Node */}
        <div className="flex flex-col items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-950/50 px-4 py-3 text-center">
          <McpServerIcon className="h-8 w-8" />
          <span className="font-mono text-xs font-semibold text-white whitespace-nowrap">/mcp · /search</span>
        </div>

        {/* Connector 2 */}
        <svg viewBox="0 0 48 16" className="h-4 w-10 shrink-0 text-sky-400" fill="none" aria-hidden="true">
          <path d="M2 8h40m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        {/* Right: Free Public APIs */}
        <div className="grid grid-cols-2 gap-1.5">
          {sources.map((src) => (
            <div
              key={src.label}
              className="rounded border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 whitespace-nowrap"
            >
              {src.label}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 font-mono text-[11px] text-slate-400">
        <span>Zero paid search keys</span>
        <span>5s timeout · 10m TTL cache</span>
      </div>
    </div>
  );
}
