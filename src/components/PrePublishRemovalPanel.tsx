import { CheckCircle2, Lock } from 'lucide-react';

interface SurfaceVisibilityEntry {
  surface: string;
  visibility: 'public' | 'owner';
  contains: string;
  protectionNote: string;
}

const SURFACE_VISIBILITY_ROWS: SurfaceVisibilityEntry[] = [
  {
    surface: 'Overview',
    visibility: 'public',
    contains: 'Hero overview, live knowledge hub diagram, mission quote, instant search, and Creator card.',
    protectionNote: 'Visible to everyone with live 2/min & 30/day guest counters.',
  },
  {
    surface: 'Open Swagger',
    visibility: 'public',
    contains: 'OpenAPI 3.1 explorer (/openapi.json, v1.1.0) and interactive endpoint tester.',
    protectionNote: 'Visible to everyone. No owner secrets or query history exposed.',
  },
  {
    surface: 'Playground',
    visibility: 'public',
    contains: 'Interactive GET /search playground and normalized JSON inspector.',
    protectionNote: 'Visible to everyone. Cache bypass flag restricted to owner tier.',
  },
  {
    surface: 'Connect your AI',
    visibility: 'public',
    contains: 'Personal smcp_ Bearer token creator (after Google Sign-In), MCP snippets, and /api/deploy-files templates.',
    protectionNote: 'Visible to everyone; personal token endpoints require direct Google Sign-In.',
  },
  {
    surface: 'Setup & Health',
    visibility: 'owner',
    contains: 'Deep upstream adapter probes (?deep=true), MCP workbench, recent query metrics, cache controls, and Firestore audit logs.',
    protectionNote: 'Hidden from navigation for non-owners; backend enforced by requireOwnerAccess.',
  },
  {
    surface: 'Pitch & Deck',
    visibility: 'owner',
    contains: 'Architecture walkthrough, benchmarks, and deployment deck.',
    protectionNote: 'Hidden from navigation for non-owners; accessible only when signed in as verified owner.',
  },
];

export function PrePublishRemovalPanel() {
  return (
    <div className="space-y-6">
      <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Role-Based Tab &amp; Route Visibility Audit
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            All owner controls stay isolated behind role-based navigation and server-side{' '}
            <code className="font-mono text-xs text-slate-800 dark:text-slate-200">requireOwnerAccess</code> checks—visitors and personal tokens only see public tabs and public deploy templates.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="theme-surface-muted border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr className="h-10">
                <th className="px-6 font-medium">Tab / Route Surface</th>
                <th className="px-4 font-medium">Visibility</th>
                <th className="px-4 font-medium">Contents</th>
                <th className="px-6 font-medium">Enforced Guardrail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {SURFACE_VISIBILITY_ROWS.map((row) => (
                <tr key={row.surface} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-6 py-3.5 font-semibold text-slate-900 dark:text-slate-100">
                    {row.surface}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {row.visibility === 'public' ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>EVERYONE</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-blue-700 dark:text-sky-400">
                        <Lock className="h-3.5 w-3.5" />
                        <span>OWNER ONLY</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400">{row.contains}</td>
                  <td className="px-6 py-3.5 text-slate-600 dark:text-slate-400">{row.protectionNote}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
