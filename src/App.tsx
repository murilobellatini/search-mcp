import { useState } from 'react';
import { LandingPage, type NavigationTarget } from './components/LandingPage.tsx';
import { McpInspector } from './components/McpInspector.tsx';
import { RaspberryPiRepo } from './components/RaspberryPiRepo.tsx';
import { SearchPlayground } from './components/SearchPlayground.tsx';
import { SearchMetricsPanel } from './components/SearchMetricsPanel.tsx';
import { SetupHealthExport } from './components/SetupHealthExport.tsx';
import { SourcesAndCache } from './components/SourcesAndCache.tsx';
import { SwaggerExplorer } from './components/SwaggerExplorer.tsx';

type NavTab = 'overview' | 'swagger' | 'router' | 'setup' | 'repo';

const NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'swagger', label: 'Swagger' },
  { id: 'router', label: 'Router' },
  { id: 'setup', label: 'Setup & Health' },
  { id: 'repo', label: 'Pi Repo' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavigationTarget>('overview');
  const [setupSubTab, setSetupSubTab] = useState<'health' | 'mcp' | 'sources'>('health');
  const [mcpTriggerToken, setMcpTriggerToken] = useState(0);

  function handleNavigate(target: NavigationTarget) {
    if (target === 'mcp') {
      setActiveTab('setup');
      setSetupSubTab('mcp');
      return;
    }
    if (target === 'setup') {
      setActiveTab('setup');
      setSetupSubTab('health');
      return;
    }
    setActiveTab(target);
  }

  function handleTestMcpHost() {
    setActiveTab('setup');
    setSetupSubTab('mcp');
    setMcpTriggerToken((prev) => prev + 1);
  }

  const currentNavId: NavTab = activeTab === 'mcp' ? 'setup' : activeTab;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-slate-900"
          >
            PiSearch MCP
          </button>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = currentNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleTestMcpHost}
              className="whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
            >
              Test MCP Host
            </button>
          </div>
        </div>

        {/* Mobile sub-navigation */}
        <nav
          aria-label="Mobile sections"
          className="flex items-center gap-4 overflow-x-auto border-t border-slate-100 px-6 py-2 text-xs font-medium md:hidden"
        >
          {NAV_ITEMS.map((item) => {
            const active = currentNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                  active
                    ? 'border-blue-600 text-slate-900'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1280px] flex-1 px-6 py-8">
        {activeTab === 'overview' && <LandingPage onNavigate={handleNavigate} />}
        {activeTab === 'swagger' && <SwaggerExplorer />}
        {activeTab === 'router' && <SearchPlayground />}
        {(activeTab === 'setup' || activeTab === 'mcp') && (
          <div className="space-y-6">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setSetupSubTab('health')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  setupSubTab === 'health'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Health, Setup & Config Export
              </button>
              <button
                type="button"
                onClick={() => setSetupSubTab('mcp')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  setupSubTab === 'mcp'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                MCP Protocol Inspector
              </button>
              <button
                type="button"
                onClick={() => setSetupSubTab('sources')}
                className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  setupSubTab === 'sources'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Search Metrics & Cache
              </button>
            </div>
            {setupSubTab === 'health' && <SetupHealthExport />}
            {setupSubTab === 'mcp' && <McpInspector autoTriggerToken={mcpTriggerToken} />}
            {setupSubTab === 'sources' && (
              <div className="space-y-6">
                <SearchMetricsPanel />
                <SourcesAndCache />
              </div>
            )}
          </div>
        )}
        {activeTab === 'repo' && <RaspberryPiRepo />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-6 py-4 text-xs text-slate-500">
          <span>PiSearch MCP Host · MIT License · Created by Murilo Bell</span>
          <span>
            Tagesschau content is restricted to private, non-commercial use. Wikimedia requests include a contact User-Agent.
          </span>
        </div>
      </footer>
    </div>
  );
}
