import { useState } from 'react';
import { Check, CheckCircle2, Copy, Trash2 } from 'lucide-react';

interface TabAuditEntry {
  surface: string;
  visibility: 'public' | 'remove';
  contains: string;
  filesToDestroy: string[];
  actionNote: string;
}

const TAB_AUDIT_ROWS: TabAuditEntry[] = [
  {
    surface: 'Overview (Landing Page)',
    visibility: 'public',
    contains: 'Hero pitch, live interactive knowledge hub diagram, aggregate counts, quick router.',
    filesToDestroy: [],
    actionNote: 'Keep public. Contains zero personal notes, logs, or server internals.',
  },
  {
    surface: 'Swagger',
    visibility: 'public',
    contains: 'OpenAPI 3.1 explorer (/openapi.json) and live endpoint tester.',
    filesToDestroy: [],
    actionNote: 'Keep public. Standard developer API reference.',
  },
  {
    surface: 'Router',
    visibility: 'public',
    contains: 'Interactive GET /search playground and normalized JSON viewer.',
    filesToDestroy: [],
    actionNote: 'Keep public so visitors can try live auto-routing.',
  },
  {
    surface: 'Connect AI',
    visibility: 'public',
    contains: 'Copy-paste MCP & REST setup snippets (Claude Code, Replit, Cursor, OpenCode) + open-source file kit.',
    filesToDestroy: [],
    actionNote: 'Keep public. /api/repo-files only serves allowlisted open-source files.',
  },
  {
    surface: 'Setup & Health -> Health & Configs',
    visibility: 'remove',
    contains: 'Server uptime, listening port, deep upstream probes, blocked bot counter, .env secrets template, login lock controls.',
    filesToDestroy: ['src/components/SetupHealthExport.tsx'],
    actionNote: 'Owner-only diagnostics. Delete component & remove tab before public release.',
  },
  {
    surface: 'Setup & Health -> MCP Inspector',
    visibility: 'remove',
    contains: 'Direct internal JSON-RPC 2.0 protocol workbench against POST /mcp.',
    filesToDestroy: ['src/components/McpInspector.tsx'],
    actionNote: 'Owner-only test harness. Remove before publishing (external AI clients use /mcp directly).',
  },
  {
    surface: 'Setup & Health -> Search Metrics & Cache',
    visibility: 'remove',
    contains: 'Recent search query log, cached keys list, Clear Cache & Probe All Adapters admin buttons.',
    filesToDestroy: ['src/components/SearchMetricsPanel.tsx', 'src/components/SourcesAndCache.tsx'],
    actionNote: 'Confidential query logs & cache admin controls. Destroy before public release.',
  },
  {
    surface: 'Setup & Health -> Pre-Publish Removal',
    visibility: 'remove',
    contains: 'This cleanup checklist and git-history scrub commands.',
    filesToDestroy: ['src/components/PrePublishRemovalPanel.tsx', 'src/components/OwnerTabBanner.tsx'],
    actionNote: 'Internal owner checklist. Delete together with the Setup & Health tab.',
  },
  {
    surface: 'Pitch & Deck',
    visibility: 'remove',
    contains: 'Owner speaking notes ("Say it out loud"), competitor sales deck, and personal study notebook.',
    filesToDestroy: ['src/components/ArchitectureDeck.tsx'],
    actionNote: 'Personal prep & positioning notes. Delete and purge from git history before publishing.',
  },
];

const DESTROY_FILES_LIST = [
  'src/components/SetupHealthExport.tsx',
  'src/components/McpInspector.tsx',
  'src/components/SearchMetricsPanel.tsx',
  'src/components/SourcesAndCache.tsx',
  'src/components/ArchitectureDeck.tsx',
  'src/components/OwnerTabBanner.tsx',
  'src/components/PrePublishRemovalPanel.tsx',
];

export function PrePublishRemovalPanel() {
  const [copiedBlock, setCopiedBlock] = useState<'orphan' | 'filter' | null>(null);

  const orphanScript = [
    '# 1. Delete owner-only & pre-publish files from the working tree',
    `rm -f ${DESTROY_FILES_LIST.join(' ')}`,
    '',
    '# 2. Remove references in src/App.tsx (keep Overview, Swagger, Router, Connect AI)',
    '# 3. Publish a clean single initial commit with zero prior git history:',
    'git checkout --orphan public-release',
    'git add -A',
    'git commit -m "feat: initial open-source release of Search MCP"',
    'git branch -D main',
    'git branch -m main',
  ].join('\n');

  const filterRepoScript = [
    '# Alternative if you want to keep existing commit history while erasing owner-only files forever:',
    'pip install git-filter-repo',
    'git filter-repo --force --invert-paths \\',
    ...DESTROY_FILES_LIST.map((f, idx) =>
      `  --path ${f}${idx < DESTROY_FILES_LIST.length - 1 ? ' \\' : ''}`
    ),
    'git push --force --all',
  ].join('\n');

  async function copyScript(text: string, key: 'orphan' | 'filter') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBlock(key);
      setTimeout(() => setCopiedBlock(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="space-y-6">
      <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Public vs. Owner-Only Tab Inventory
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Every tab labeled <span className="font-mono text-xs font-semibold text-amber-800 dark:text-amber-300">OWNER · REMOVE</span> contains diagnostics, query history, or personal prep notes that should be deleted—and scrubbed from Git history—before publishing.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr className="h-10">
                <th className="px-6 font-medium">Tab / Section</th>
                <th className="px-4 font-medium">Status</th>
                <th className="px-4 font-medium">What It Contains</th>
                <th className="px-4 font-medium">Files to Destroy</th>
                <th className="px-6 font-medium">Pre-Publish Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {TAB_AUDIT_ROWS.map((row) => (
                <tr key={row.surface} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                    {row.surface}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {row.visibility === 'public' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>PUBLIC SAFE</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
                        <Trash2 className="h-3 w-3" />
                        <span>OWNER · REMOVE</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">{row.contains}</td>
                  <td className="px-4 py-3.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {row.filesToDestroy.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <div className="space-y-1">
                        {row.filesToDestroy.map((f) => (
                          <div key={f}>{f}</div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-6 py-3.5 text-slate-600 dark:text-slate-400">{row.actionNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Method 1: Clean Orphan Public Branch (Recommended)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Wipes all prior commit history so zero owner-only tabs or notes ever existed in Git.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyScript(orphanScript, 'orphan')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedBlock === 'orphan' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedBlock === 'orphan' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {orphanScript}
          </pre>
        </div>

        <div className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Method 2: Rewrite History with git-filter-repo
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Keeps your earlier commits while removing owner-only files from every past revision.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void copyScript(filterRepoScript, 'filter')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedBlock === 'filter' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedBlock === 'filter' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {filterRepoScript}
          </pre>
        </div>
      </section>
    </div>
  );
}
