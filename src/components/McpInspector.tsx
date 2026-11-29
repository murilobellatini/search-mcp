import { appOrigin } from '../lib/base.ts';
import { useEffect, useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';

type McpMethodPreset =
  | 'initialize'
  | 'tools/list'
  | 'resources/list'
  | 'prompts/list'
  | 'resources/read:playbook'
  | 'tools/call:search_knowledge'
  | 'tools/call:wikipedia_summary'
  | 'tools/call:wikidata_sparql';

const PRESET_PAYLOADS: Record<
  McpMethodPreset,
  { label: string; description: string; payload: Record<string, unknown> }
> = {
  initialize: {
    label: 'initialize',
    description: 'Perform MCP protocol handshake and inspect server capabilities.',
    payload: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'search-mcp-web-inspector', version: '1.0.0' },
      },
    },
  },
  'tools/list': {
    label: 'tools/list',
    description: 'List all registered Search Router MCP tools and input schemas.',
    payload: {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    },
  },
  'resources/list': {
    label: 'resources/list',
    description: 'List MCP resources exposed by this host.',
    payload: {
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/list',
      params: {},
    },
  },
  'prompts/list': {
    label: 'prompts/list',
    description: 'List reusable MCP prompt templates.',
    payload: {
      jsonrpc: '2.0',
      id: 4,
      method: 'prompts/list',
      params: {},
    },
  },
  'resources/read:playbook': {
    label: 'resources/read (playbook)',
    description: 'Read search-router://playbook directly from the MCP host.',
    payload: {
      jsonrpc: '2.0',
      id: 5,
      method: 'resources/read',
      params: {
        uri: 'search-router://playbook',
      },
    },
  },
  'tools/call:search_knowledge': {
    label: 'tools/call (search_knowledge)',
    description: 'Invoke the search_knowledge tool via Streamable HTTP JSON-RPC.',
    payload: {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'search_knowledge',
        arguments: {
          q: 'Model Context Protocol',
          type: 'auto',
          parallel: false,
        },
      },
    },
  },
  'tools/call:wikipedia_summary': {
    label: 'tools/call (wikipedia_summary)',
    description: 'Fetch a Wikipedia REST summary extract for a specific title.',
    payload: {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'wikipedia_summary',
        arguments: {
          title: 'Model Context Protocol',
        },
      },
    },
  },
  'tools/call:wikidata_sparql': {
    label: 'tools/call (wikidata_sparql)',
    description: 'Execute a read-only SELECT SPARQL query against Wikidata.',
    payload: {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: {
        name: 'wikidata_sparql',
        arguments: {
          sparql:
            'SELECT ?item ?itemLabel WHERE { ?item wdt:P31 wd:Q2495 . SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 5',
        },
      },
    },
  },
};

interface McpInspectorProps {
  autoTriggerToken?: number;
  authToken?: string | null;
}

export function McpInspector({ autoTriggerToken = 0, authToken = null }: McpInspectorProps) {
  const [selectedPreset, setSelectedPreset] = useState<McpMethodPreset>('tools/list');
  const [requestBody, setRequestBody] = useState(() =>
    JSON.stringify(PRESET_PAYLOADS['tools/list'].payload, null, 2)
  );
  const [responseText, setResponseText] = useState<string>('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedEndpoint, setCopiedEndpoint] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? appOrigin() : 'http://localhost:8000';
  const streamableUrl = `${origin}/mcp`;
  const sseUrl = `${origin}/sse`;

  async function sendRpc(rawJson: string) {
    setLoading(true);
    setError(null);
    const started = performance.now();

    try {
      const parsed = JSON.parse(rawJson);
      const res = await fetch('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(parsed),
      });

      const elapsed = Math.round(performance.now() - started);
      setLatencyMs(elapsed);
      setStatusCode(res.status);

      const text = await res.text();
      try {
        const json = JSON.parse(text);
        setResponseText(JSON.stringify(json, null, 2));
      } catch {
        setResponseText(text);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to execute MCP JSON-RPC request');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (autoTriggerToken > 0) {
      const nextJson = JSON.stringify(PRESET_PAYLOADS['tools/list'].payload, null, 2);
      setSelectedPreset('tools/list');
      setRequestBody(nextJson);
      void sendRpc(nextJson);
    }
  }, [autoTriggerToken]);

  function selectPreset(preset: McpMethodPreset) {
    setSelectedPreset(preset);
    const formatted = JSON.stringify(PRESET_PAYLOADS[preset].payload, null, 2);
    setRequestBody(formatted);
  }

  async function copyEndpoint(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedEndpoint(key);
      setTimeout(() => setCopiedEndpoint(null), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="space-y-6">
      <section className="theme-surface rounded-xl border border-slate-200 p-6 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          MCP Protocol Inspector
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Live Model Context Protocol endpoint for Search MCP via Streamable HTTP and legacy SSE.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="theme-surface-muted flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Streamable HTTP Endpoint (Recommended)</div>
              <div className="mt-0.5 truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                {streamableUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyEndpoint(streamableUrl, 'http')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedEndpoint === 'http' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedEndpoint === 'http' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="theme-surface-muted flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Legacy SSE Endpoint</div>
              <div className="mt-0.5 truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                {sseUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void copyEndpoint(sseUrl, 'sse')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedEndpoint === 'sse' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedEndpoint === 'sse' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      </section>

      <section className="theme-surface space-y-4 rounded-xl border border-slate-200 p-6 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">JSON-RPC 2.0 Workbench</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{PRESET_PAYLOADS[selectedPreset].description}</p>
          </div>

          <button
            type="button"
            onClick={() => void sendRpc(requestBody)}
            disabled={loading}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{loading ? 'Sending...' : 'Send to POST /mcp'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(PRESET_PAYLOADS) as McpMethodPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => selectPreset(key)}
              className={`whitespace-nowrap shrink-0 rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors ${
                selectedPreset === key
                  ? 'border-blue-600 bg-blue-50 font-medium text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {PRESET_PAYLOADS[key].label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="flex flex-col space-y-2">
            <label
              htmlFor="mcp-request-editor"
              className="text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Request Payload (POST /mcp)
            </label>
            <textarea
              id="mcp-request-editor"
              value={requestBody}
              onChange={(e) => setRequestBody(e.target.value)}
              rows={16}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-300 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700"
            />
          </div>

          <div className="flex flex-col space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="font-medium">Server Response</span>
              {statusCode !== null && (
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  HTTP {statusCode} · {latencyMs} ms
                </span>
              )}
            </div>
            {error ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            ) : (
              <pre className="h-[346px] overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300 dark:border-slate-800">
                {responseText || 'Click "Send to POST /mcp" to inspect the live server response.'}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
