import { appOrigin, withBase } from '../lib/base.ts';
import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { RepoFileEntry } from '../shared/types.ts';
import type { AccessTier } from './AuthGatePanel.tsx';
import { PersonalTokenSection } from './PersonalTokenSection.tsx';

type ClientGuideId = 'claude-code' | 'claude-desktop' | 'cursor' | 'replit' | 'opencode';

interface ClientGuideSpec {
  id: ClientGuideId;
  name: string;
  subtitle: string;
  steps: string[];
  snippetTitle: string;
  snippetLanguage: string;
  getSnippet: (baseUrl: string, bearerToken?: string) => string;
}

const CLIENT_GUIDES: ClientGuideSpec[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    subtitle: 'Run one CLI command in your terminal to add Search MCP globally or per project.',
    steps: [
      'Copy the command below.',
      'Run it in your terminal where Claude Code is installed.',
      'Ask Claude Code to search Wikipedia, public data, or news via Search MCP.',
    ],
    snippetTitle: 'Terminal command',
    snippetLanguage: 'bash',
    getSnippet: (baseUrl, bearerToken) =>
      bearerToken
        ? `claude mcp add --transport http search-mcp ${baseUrl}/mcp --header "Authorization: Bearer ${bearerToken}"`
        : `claude mcp add --transport http search-mcp ${baseUrl}/mcp`,
  },
  {
    id: 'replit',
    name: 'Replit / Custom AI',
    subtitle: 'Give Replit Agent, ChatGPT Actions, or any HTTP agent the OpenAPI schema or REST endpoint.',
    steps: [
      'Copy the prompt or OpenAPI URL below.',
      'Paste it into Replit Agent, Custom GPT Actions, or your agent tool config.',
      'Your AI will call GET /search and receive clean [{source, title, url, snippet, date}] JSON.',
    ],
    snippetTitle: 'Paste into Replit Agent or your AI prompt',
    snippetLanguage: 'text',
    getSnippet: (baseUrl, bearerToken) => `Use Search MCP as your free web & knowledge search tool:
- OpenAPI Spec: ${baseUrl}/openapi.json
- Search Endpoint: GET ${baseUrl}/search?q={query}&type=auto
  - Returns JSON array: [{ source, title, url, snippet, date }]
  - Route types: auto | wiki | data | news | web
- MCP Streamable HTTP: POST ${baseUrl}/mcp${
      bearerToken ? `\n- Required Header: Authorization: Bearer ${bearerToken}` : ''
    }`,
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    subtitle: 'Paste into your Claude Desktop configuration file and restart the app.',
    steps: [
      'Open Claude Desktop Settings -> Developer -> Edit Config.',
      'Paste this block into claude_desktop_config.json.',
      'Restart Claude Desktop and look for the search-mcp tools.',
    ],
    snippetTitle: 'claude_desktop_config.json',
    snippetLanguage: 'json',
    getSnippet: (baseUrl, bearerToken) =>
      JSON.stringify(
        {
          mcpServers: {
            'search-mcp': {
              type: 'streamable-http',
              url: `${baseUrl}/mcp`,
              ...(bearerToken
                ? { headers: { Authorization: `Bearer ${bearerToken}` } }
                : {}),
            },
          },
        },
        null,
        2
      ),
  },
  {
    id: 'cursor',
    name: 'Cursor',
    subtitle: 'Drop into ~/.cursor/mcp.json (global) or .cursor/mcp.json (project).',
    steps: [
      'Open Cursor Settings -> MCP -> Add new global MCP server.',
      'Paste the JSON below into .cursor/mcp.json.',
      'Save the file and enable search-mcp in Cursor.',
    ],
    snippetTitle: '.cursor/mcp.json',
    snippetLanguage: 'json',
    getSnippet: (baseUrl, bearerToken) =>
      JSON.stringify(
        {
          mcpServers: {
            'search-mcp': {
              url: `${baseUrl}/mcp`,
              transport: 'streamable-http',
              ...(bearerToken
                ? { headers: { Authorization: `Bearer ${bearerToken}` } }
                : {}),
            },
          },
        },
        null,
        2
      ),
  },
  {
    id: 'opencode',
    name: 'OpenCode / cURL',
    subtitle: 'Standard remote MCP entry for OpenCode or direct JSON-RPC calls.',
    steps: [
      'Copy the configuration into opencode.json.',
      'Or test directly with curl against POST /mcp.',
    ],
    snippetTitle: 'opencode.json',
    snippetLanguage: 'json',
    getSnippet: (baseUrl, bearerToken) =>
      JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            'search-mcp': {
              type: 'remote',
              url: `${baseUrl}/mcp`,
              enabled: true,
              ...(bearerToken
                ? { headers: { Authorization: `Bearer ${bearerToken}` } }
                : {}),
            },
          },
        },
        null,
        2
      ),
  },
];

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function ConnectAiGuide({
  authToken = null,
  canManageToken = false,
  accessTier = 'anonymous',
  starVerified = false,
  onRequestGoogleSignIn,
}: {
  authToken?: string | null;
  canManageToken?: boolean;
  accessTier?: AccessTier;
  starVerified?: boolean;
  onRequestGoogleSignIn?: () => void;
}) {
  const origin =
    typeof window !== 'undefined' ? appOrigin() : 'http://localhost:8000';

  const [hostTarget, setHostTarget] = useState<'hosted' | 'local'>('hosted');
  const [selectedClient, setSelectedClient] = useState<ClientGuideId>('claude-code');
  const [optionalBearer, setOptionalBearer] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Optional self-host deploy file explorer (/api/deploy-files only)
  const [showSelfHost, setShowSelfHost] = useState(false);
  const [files, setFiles] = useState<RepoFileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('deploy/self-host/docker-compose.yml');
  const [loadingFiles, setLoadingFiles] = useState(false);

  const baseUrl = hostTarget === 'hosted' ? origin : 'http://localhost:8000';
  const mcpUrl = `${baseUrl}/mcp`;
  const activeGuide =
    CLIENT_GUIDES.find((g) => g.id === selectedClient) ?? CLIENT_GUIDES[0];
  const snippetText = activeGuide.getSnippet(baseUrl, optionalBearer.trim() || undefined);

  useEffect(() => {
    if (!showSelfHost || files.length > 0) return;
    async function loadFiles() {
      setLoadingFiles(true);
      try {
        const res = await fetch('/api/deploy-files', {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        if (!res.ok) return;
        const json = (await res.json()) as { files: RepoFileEntry[] };
        setFiles(json.files);
        if (json.files.length > 0) {
          setSelectedPath(json.files[0].path);
        }
      } finally {
        setLoadingFiles(false);
      }
    }
    void loadFiles();
  }, [showSelfHost, files.length, authToken]);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0] ?? null;

  async function copyValue(value: string, id: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  function downloadBootstrapScript() {
    if (files.length === 0) return;
    const lines: string[] = [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      '',
      'TARGET_DIR="${1:-search-mcp-deploy}"',
      'mkdir -p "${TARGET_DIR}"',
      'cd "${TARGET_DIR}"',
      'echo "==> Writing Search MCP deployment files into $(pwd)..."',
      '',
    ];

    for (const file of files) {
      const dir = file.path.includes('/') ? file.path.slice(0, file.path.lastIndexOf('/')) : '';
      if (dir) {
        lines.push(`mkdir -p "${dir}"`);
      }
      const b64 = encodeUtf8Base64(file.content);
      lines.push(`printf '%s' '${b64}' | base64 -d > "${file.path}"`);
    }

    lines.push(
      '',
      'if [ -f deploy/self-host/install.sh ]; then chmod +x deploy/self-host/install.sh; fi',
      'echo "==> Ready! Run with Docker Compose:"',
      'echo "    cd deploy/self-host && docker compose up -d --build"',
      ''
    );

    const blob = new Blob([lines.join('\n')], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'search-mcp-deploy.sh';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* 1. Direct Copy-Paste URL Banner */}
      <section className="theme-surface rounded-xl border border-slate-200 p-6 dark:border-slate-800">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Connect your AI
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Sign in below to generate your <code className="font-mono">smcp_</code> Bearer token, then paste the 1-line snippet into your AI client.
            </p>
          </div>

          <div
            role="group"
            aria-label="Target host URL"
            className="theme-surface-muted inline-flex items-center gap-1 self-start rounded-lg border border-slate-200 p-1 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => setHostTarget('hosted')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                hostTarget === 'hosted'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Use This Hosted URL
            </button>
            <button
              type="button"
              onClick={() => setHostTarget('local')}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                hostTarget === 'local'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              Self-Hosted (:8000)
            </button>
          </div>
        </div>

        {/* Single Clear Endpoint Box + Optional Bearer Field */}
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="theme-surface-muted flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800 lg:col-span-7">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Your MCP Endpoint URL
              </div>
              <div className="mt-0.5 truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                {mcpUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyValue(mcpUrl, 'mcp-url')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700"
            >
              {copiedId === 'mcp-url' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedId === 'mcp-url' ? 'Copied URL' : 'Copy MCP URL'}</span>
            </button>
          </div>

          <div className="theme-surface-muted flex flex-col justify-center rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800 lg:col-span-5">
            <label
              htmlFor="connect-optional-bearer"
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              Required Bearer Token (auto-filled when created below)
            </label>
            <input
              id="connect-optional-bearer"
              type="text"
              value={optionalBearer}
              onChange={(e) => setOptionalBearer(e.target.value)}
              placeholder="Required smcp_... Bearer token"
              className="mt-1 h-8 w-full rounded border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {/* R3 Personal Bearer Token Management (Direct Google or Owner Sign-In) */}
        <div className="mt-4">
          <PersonalTokenSection
            authToken={authToken}
            canManageToken={canManageToken}
            accessTier={accessTier}
            starVerified={starVerified}
            onTokenCreated={(tok) => setOptionalBearer(tok)}
            onTokenRevoked={(revokedTok) => {
              if (revokedTok && optionalBearer.trim() === revokedTok) {
                setOptionalBearer('');
              }
            }}
            onRequestSignIn={onRequestGoogleSignIn}
          />
        </div>

        {/* 3 Plain-Language Steps */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 dark:border-slate-800 md:grid-cols-3">
          <div>
            <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
              Step 1
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pick your AI tool
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Choose Claude Code, Replit, Claude Desktop, Cursor, or OpenCode below.
            </p>
          </div>
          <div>
            <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
              Step 2
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Copy &amp; paste once
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Run the 1-line command or paste the snippet into your AI client config.
            </p>
          </div>
          <div>
            <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
              Step 3
            </div>
            <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Review &amp; run
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Try asking: &ldquo;Search the latest AI news&rdquo; — agents confirm queries via HITL by default.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="leading-relaxed">
            <strong>Human-in-the-Loop by Default (No Confidential Data Leakage):</strong>{' '}
            <code className="font-mono">/mcp</code> marks all tools <code className="font-mono">readOnlyHint: true</code>, exposes{' '}
            <code className="font-mono">dryRun: true</code> query preview + the <code className="font-mono">hitl_compliant_search</code> prompt, and blocks outbound queries containing API keys, Bearer tokens, or private keys.
          </div>
        </div>
      </section>

      {/* 2. Client-Specific Copy-Paste Onboarding */}
      <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          {CLIENT_GUIDES.map((guide) => {
            const active = guide.id === activeGuide.id;
            return (
              <button
                key={guide.id}
                type="button"
                onClick={() => setSelectedClient(guide.id)}
                className={`whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {guide.name}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="space-y-4 border-b border-slate-200 p-6 dark:border-slate-800 lg:col-span-5 lg:border-b-0 lg:border-r">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {activeGuide.name}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {activeGuide.subtitle}
              </p>
            </div>

            <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              {activeGuide.steps.map((step, i) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>

            <div className="border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <span>Machine-readable discovery files: </span>
              <a
                href={withBase('/llms.txt')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline dark:text-blue-400"
              >
                <span>/llms.txt</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <span className="mx-1.5">·</span>
              <a
                href={withBase('/openapi.json')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono text-blue-700 hover:underline dark:text-blue-400"
              >
                <span>/openapi.json</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-col lg:col-span-7">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Terminal className="h-3.5 w-3.5 text-slate-400" />
                <span>{activeGuide.snippetTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => void copyValue(snippetText, `snippet-${activeGuide.id}`)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedId === `snippet-${activeGuide.id}` ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedId === `snippet-${activeGuide.id}` ? 'Copied' : 'Copy Snippet'}
                </span>
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
              {snippetText}
            </pre>
          </div>
        </div>
      </section>

      {/* 3. Optional Self-Host Deploy Templates (/api/deploy-files) */}
      <section className="theme-surface overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setShowSelfHost((prev) => !prev)}
          className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Want to run your own server? (Optional Self-Host Kit)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Download Docker Compose, Dockerfile, systemd, SearXNG, and `.env.example` deployment templates.
            </p>
          </div>
          {showSelfHost ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
          )}
        </button>

        {showSelfHost && (
          <div className="border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-3.5 dark:border-slate-800">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Deploy with <code className="font-mono text-slate-800 dark:text-slate-200">deploy/self-host/docker-compose.yml</code> or clone the open-source repo.
              </div>
              <button
                type="button"
                onClick={downloadBootstrapScript}
                disabled={files.length === 0}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Deploy Kit (.sh)</span>
              </button>
            </div>

            {loadingFiles ? (
              <div className="theme-surface-muted h-64" />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <aside className="theme-surface-muted border-b border-slate-200 dark:border-slate-800 lg:col-span-4 lg:border-b-0 lg:border-r">
                  <ul className="max-h-96 divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
                    {files.map((file) => {
                      const isActive = activeFile?.path === file.path;
                      return (
                        <li key={file.path}>
                          <button
                            type="button"
                            onClick={() => setSelectedPath(file.path)}
                            className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition-colors ${
                              isActive
                                ? 'bg-blue-50/90 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200'
                                : 'text-slate-700 hover:bg-slate-100/70 dark:text-slate-300 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <FileCode2
                              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                              }`}
                            />
                            <span className="truncate font-mono text-xs">{file.path}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </aside>

                <div className="flex flex-col lg:col-span-8">
                  {activeFile && (
                    <>
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
                        <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {activeFile.path}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyValue(activeFile.content, 'source-file')}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          {copiedId === 'source-file' ? (
                            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedId === 'source-file' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <pre className="max-h-96 flex-1 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                        {activeFile.content}
                      </pre>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
