import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Download, Play } from 'lucide-react';

interface OpenApiParameter {
  name: string;
  in: 'query' | 'path' | 'header';
  required?: boolean;
  description?: string;
  schema?: {
    type?: string;
    enum?: string[];
    default?: unknown;
  };
  example?: unknown;
}

interface OpenApiOperation {
  tags?: string[];
  summary?: string;
  description?: string;
  parameters?: OpenApiParameter[];
  requestBody?: {
    required?: boolean;
    content?: {
      'application/json'?: {
        example?: unknown;
        schema?: unknown;
      };
    };
  };
  responses?: Record<
    string,
    {
      description?: string;
      headers?: Record<string, { description?: string }>;
    }
  >;
}

interface OpenApiSpec {
  openapi: string;
  info: {
    title: string;
    version: string;
    description: string;
  };
  tags?: Array<{ name: string; description: string }>;
  paths: Record<string, Record<string, OpenApiOperation>>;
  components?: {
    schemas?: Record<string, unknown>;
  };
}

interface EndpointExecutionResult {
  status: number;
  latencyMs: number;
  headers: Record<string, string>;
  bodyText: string;
  curl: string;
}

function EndpointRow({
  path,
  method,
  operation,
  defaultOpen,
}: {
  path: string;
  method: string;
  operation: OpenApiOperation;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [paramValues, setParamValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const p of operation.parameters ?? []) {
      if (p.example !== undefined) {
        initial[p.name] = String(p.example);
      } else if (p.schema?.default !== undefined) {
        initial[p.name] = String(p.schema.default);
      } else {
        initial[p.name] = '';
      }
    }
    return initial;
  });

  const [requestBodyText, setRequestBodyText] = useState<string>(() => {
    const example = operation.requestBody?.content?.['application/json']?.example;
    return example ? JSON.stringify(example, null, 2) : '';
  });

  const [executing, setExecuting] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [result, setResult] = useState<EndpointExecutionResult | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const upperMethod = method.toUpperCase();
  const isPost = upperMethod === 'POST';
  const isSseStream = path === '/sse';

  async function handleExecute() {
    if (isSseStream) {
      setExecError(
        'GET /sse opens a persistent text/event-stream connection for MCP clients. Test it using curl -N or an MCP client.'
      );
      return;
    }

    setExecuting(true);
    setExecError(null);

    const qs = new URLSearchParams();
    for (const p of operation.parameters ?? []) {
      const val = (paramValues[p.name] ?? '').trim();
      if (val !== '') {
        qs.set(p.name, val);
      }
    }
    const queryStr = qs.toString();
    const requestUrl = queryStr ? `${path}?${queryStr}` : path;
    const fullOriginUrl = `${window.location.origin}${requestUrl}`;

    let curl = `curl -i "${fullOriginUrl}"`;
    const fetchInit: RequestInit = {
      method: upperMethod,
      headers: {
        Accept: 'application/json, text/event-stream',
      },
    };

    if (isPost && requestBodyText.trim()) {
      try {
        JSON.parse(requestBodyText);
      } catch {
        setExecError('Request body must be valid JSON.');
        setExecuting(false);
        return;
      }
      fetchInit.headers = {
        ...fetchInit.headers,
        'Content-Type': 'application/json',
      };
      fetchInit.body = requestBodyText;
      curl = `curl -i -X POST "${fullOriginUrl}" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '${requestBodyText.replace(/\s+/g, ' ')}'`;
    } else if (isPost) {
      curl = `curl -i -X POST "${fullOriginUrl}"`;
    }

    const started = performance.now();
    try {
      const res = await fetch(requestUrl, fetchInit);
      const latencyMs = Math.round(performance.now() - started);
      const headers: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        if (
          key.startsWith('x-') ||
          key === 'content-type' ||
          key === 'cache-control'
        ) {
          headers[key] = value;
        }
      });
      const raw = await res.text();
      let formatted = raw;
      try {
        formatted = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        // Keep raw text
      }
      setResult({
        status: res.status,
        latencyMs,
        headers,
        bodyText: formatted,
        curl,
      });
    } catch (err) {
      setExecError(err instanceof Error ? err.message : 'Request execution failed');
    } finally {
      setExecuting(false);
    }
  }

  async function copyCurl() {
    if (!result?.curl) return;
    try {
      await navigator.clipboard.writeText(result.curl);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="border-b border-slate-200 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-slate-50"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`inline-flex w-14 shrink-0 items-center justify-center rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${
              isPost
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-blue-200 bg-blue-50 text-blue-800'
            }`}
          >
            {upperMethod}
          </span>
          <span className="truncate font-mono text-sm font-semibold text-slate-900">{path}</span>
          <span className="hidden truncate text-xs text-slate-500 sm:inline">
            {operation.summary}
          </span>
        </div>
        {open ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      {open && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-5 space-y-5">
          {operation.description && (
            <p className="text-sm leading-relaxed text-slate-600">{operation.description}</p>
          )}

          {operation.parameters && operation.parameters.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-800">Query Parameters</div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr className="h-9">
                      <th className="px-4 font-medium">Name</th>
                      <th className="px-4 font-medium">Type</th>
                      <th className="px-4 font-medium">Value (Try it out)</th>
                      <th className="px-4 font-medium">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {operation.parameters.map((param) => (
                      <tr key={param.name} className="align-top">
                        <td className="px-4 py-3 font-mono font-medium text-slate-900">
                          {param.name}
                          {param.required && (
                            <span className="ml-1 text-red-600" title="Required">
                              *
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500">
                          {param.schema?.type ?? 'string'}
                        </td>
                        <td className="px-4 py-2.5">
                          {param.schema?.enum ? (
                            <select
                              value={paramValues[param.name] ?? ''}
                              onChange={(e) =>
                                setParamValues((prev) => ({
                                  ...prev,
                                  [param.name]: e.target.value,
                                }))
                              }
                              aria-label={param.name}
                              className="h-8 rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            >
                              {param.schema.enum.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={paramValues[param.name] ?? ''}
                              onChange={(e) =>
                                setParamValues((prev) => ({
                                  ...prev,
                                  [param.name]: e.target.value,
                                }))
                              }
                              aria-label={param.name}
                              placeholder={param.schema?.default !== undefined ? String(param.schema.default) : ''}
                              className="h-8 w-full min-w-[160px] rounded-md border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {param.description ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {operation.requestBody && (
            <div className="space-y-2">
              <label
                htmlFor={`body-${method}-${path}`}
                className="block text-xs font-semibold text-slate-800"
              >
                Request Body (application/json)
              </label>
              <textarea
                id={`body-${method}-${path}`}
                value={requestBodyText}
                onChange={(e) => setRequestBodyText(e.target.value)}
                rows={7}
                spellCheck={false}
                className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Responses:</span>
              {Object.entries(operation.responses ?? {}).map(([code, info]) => (
                <span key={code} className="font-mono text-slate-700">
                  {code} ({info.description ?? 'OK'})
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleExecute()}
              disabled={executing}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{executing ? 'Executing...' : 'Execute Request'}</span>
            </button>
          </div>

          {execError && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              {execError}
            </div>
          )}

          {result && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-3 font-mono text-xs">
                  <span
                    className={`font-semibold ${
                      result.status >= 200 && result.status < 300
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    HTTP {result.status}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="tabular-nums text-slate-600">{result.latencyMs} ms</span>
                </div>

                <button
                  type="button"
                  onClick={() => void copyCurl()}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedCurl ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedCurl ? 'Copied curl' : 'Copy curl'}</span>
                </button>
              </div>

              {Object.keys(result.headers).length > 0 && (
                <div className="font-mono text-[11px] text-slate-500">
                  {Object.entries(result.headers)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(' · ')}
                </div>
              )}

              <pre className="max-h-80 overflow-auto rounded-lg bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100">
                {result.bodyText}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SwaggerExplorer() {
  const [spec, setSpec] = useState<OpenApiSpec | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadSpec() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/openapi.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as OpenApiSpec;
        setSpec(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load OpenAPI specification');
      } finally {
        setLoading(false);
      }
    }
    void loadSpec();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-32 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !spec) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        {error || 'Unable to load /openapi.json'}
      </div>
    );
  }

  const tagGroups = spec.tags ?? [{ name: 'All', description: '' }];
  const operationsByTag = new Map<
    string,
    Array<{ path: string; method: string; operation: OpenApiOperation }>
  >();

  for (const tag of tagGroups) {
    operationsByTag.set(tag.name, []);
  }

  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      const tag = operation.tags?.[0] ?? 'All';
      if (!operationsByTag.has(tag)) operationsByTag.set(tag, []);
      operationsByTag.get(tag)!.push({ path, method, operation });
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono">OpenAPI {spec.openapi}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">v{spec.info.version}</span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              {spec.info.title}
            </h1>
            <p className="max-w-3xl text-sm text-slate-600">{spec.info.description}</p>
          </div>

          <a
            href="/openapi.json"
            download="pisearch-openapi.json"
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download /openapi.json</span>
          </a>
        </div>
      </section>

      {Array.from(operationsByTag.entries()).map(([tagName, ops]) => {
        if (ops.length === 0) return null;
        const tagMeta = tagGroups.find((t) => t.name === tagName);
        return (
          <section key={tagName} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">{tagName}</h2>
              {tagMeta?.description && (
                <p className="mt-0.5 text-xs text-slate-500">{tagMeta.description}</p>
              )}
            </div>
            <div>
              {ops.map((entry) => (
                <EndpointRow
                  key={`${entry.method}:${entry.path}`}
                  path={entry.path}
                  method={entry.method}
                  operation={entry.operation}
                  defaultOpen={entry.path === '/search'}
                />
              ))}
            </div>
          </section>
        );
      })}

      {spec.components?.schemas && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Component Schemas</h2>
          <pre className="max-h-96 overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {JSON.stringify(spec.components.schemas, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
