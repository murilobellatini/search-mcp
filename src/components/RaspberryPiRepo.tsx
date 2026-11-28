import { useEffect, useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileCode2, Share2 } from 'lucide-react';
import type { RepoFileEntry } from '../shared/types.ts';

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function sanitizeShareUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function RaspberryPiRepo() {
  const [files, setFiles] = useState<RepoFileEntry[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('README.md');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [repoUrlInput, setRepoUrlInput] = useState(
    'https://github.com/murilobell/pisearch-mcp-host'
  );
  const [authorHandle, setAuthorHandle] = useState('Murilo Bell');

  useEffect(() => {
    async function loadFiles() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/repo-files');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { files: RepoFileEntry[] };
        setFiles(json.files);
        if (json.files.length > 0 && !json.files.some((f) => f.path === selectedPath)) {
          setSelectedPath(json.files[0].path);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load repository files');
      } finally {
        setLoading(false);
      }
    }
    void loadFiles();
  }, []);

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

  function downloadSingleFile(file: RepoFileEntry) {
    const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.path.split('/').pop() || 'file.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadBootstrapScript() {
    if (files.length === 0) return;

    const lines: string[] = [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      '',
      'TARGET_DIR="${1:-pisearch-mcp-host}"',
      'mkdir -p "${TARGET_DIR}"',
      'cd "${TARGET_DIR}"',
      'echo "==> Writing reproducible PiSearch MCP Host repository into $(pwd)..."',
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
      'chmod +x deploy/pi/install.sh',
      'echo "==> Repository scaffolded! Next steps on your Raspberry Pi:"',
      'echo "    Option A (Docker + SearXNG): cd ${TARGET_DIR}/deploy/pi && docker compose up -d --build"',
      'echo "    Option B (Native systemd)  : cd ${TARGET_DIR} && ./deploy/pi/install.sh"',
      ''
    );

    const blob = new Blob([lines.join('\n')], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pisearch-mcp-bootstrap.sh';
    a.click();
    URL.revokeObjectURL(url);
  }

  const safeRepoUrl = sanitizeShareUrl(repoUrlInput) ?? 'https://github.com/murilobell/pisearch-mcp-host';
  const linkedInShareHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(
    safeRepoUrl
  )}`;

  const linkedInPostCopy = `I just open-sourced PiSearch MCP Host (MIT) — a lightweight Model Context Protocol server and search router that gives any AI free web & knowledge search with zero paid API keys.

It routes queries across Wikipedia, Wikidata, Tagesschau, GDELT, Hacker News, and self-hosted SearXNG, includes an OpenAPI 3.1 / Swagger UI, and runs on a Raspberry Pi via Docker Compose or systemd.

Repository & setup: ${safeRepoUrl}
Author: ${authorHandle.trim() || 'Murilo Bell'}

#opensource #mcp #ai #raspberrypi #websearch`;

  const gitPublishCommands = `git init
git add .
git commit -m "feat: open-source PiSearch MCP Host & knowledge search router"
git branch -M main
git remote add origin ${safeRepoUrl}.git
git push -u origin main`;

  return (
    <div className="space-y-6">
      {/* Header + Bootstrap Download */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Open-Source Repository & Raspberry Pi Kit
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Structured for humans and AI collaborators (<code className="text-xs">README.md</code>,{' '}
              <code className="text-xs">AGENTS.md</code>, <code className="text-xs">CITATION.cff</code>,{' '}
              <code className="text-xs">/llms.txt</code>, and <code className="text-xs">deploy/pi/</code>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/llms.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span>/llms.txt</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <a
              href="/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span>/openapi.json</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={downloadBootstrapScript}
              disabled={files.length === 0}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Repo Bootstrap (.sh)</span>
            </button>
          </div>
        </div>
      </section>

      {/* Publish & Share Attribution Panel */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Publish & Share Links</h2>
            <p className="text-xs text-slate-500">
              Attach your public GitHub repository URL to generate git push commands and a ready-to-share LinkedIn post.
            </p>
          </div>

          <a
            href={linkedInShareHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share on LinkedIn</span>
          </a>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="share-repo-url" className="block text-xs font-medium text-slate-600">
              Public Repository URL
            </label>
            <input
              id="share-repo-url"
              type="url"
              value={repoUrlInput}
              onChange={(e) => setRepoUrlInput(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="share-author-name" className="block text-xs font-medium text-slate-600">
              Owner / Maintainer Credit
            </label>
            <input
              id="share-author-name"
              type="text"
              value={authorHandle}
              onChange={(e) => setAuthorHandle(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">Push to GitHub</span>
              <button
                type="button"
                onClick={() => void copyValue(gitPublishCommands, 'git-push')}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                {copiedId === 'git-push' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedId === 'git-push' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-700">
              {gitPublishCommands}
            </pre>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">LinkedIn Launch Post Draft</span>
              <button
                type="button"
                onClick={() => void copyValue(linkedInPostCopy, 'linkedin-copy')}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
              >
                {copiedId === 'linkedin-copy' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedId === 'linkedin-copy' ? 'Copied' : 'Copy Post'}</span>
              </button>
            </div>
            <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
              {linkedInPostCopy}
            </pre>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Repository File Explorer */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="h-96 animate-pulse bg-slate-50" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <aside className="border-b border-slate-200 bg-slate-50/70 lg:col-span-4 lg:border-b-0 lg:border-r">
              <div className="border-b border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700">
                Repository Files ({files.length})
              </div>
              <ul className="max-h-[600px] divide-y divide-slate-200 overflow-y-auto">
                {files.map((file) => {
                  const isActive = activeFile?.path === file.path;
                  return (
                    <li key={file.path}>
                      <button
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors ${
                          isActive
                            ? 'bg-blue-50/80 text-blue-900'
                            : 'text-slate-700 hover:bg-slate-100/70'
                        }`}
                      >
                        <FileCode2
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            isActive ? 'text-blue-600' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-mono text-xs font-medium">{file.path}</div>
                          <div className="mt-0.5 line-clamp-1 text-[11px] text-slate-500">
                            {file.description}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            <div className="flex flex-col lg:col-span-8">
              {activeFile && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-slate-900">
                        {activeFile.path}
                      </div>
                      <div className="text-xs text-slate-500">{activeFile.description}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyValue(activeFile.content, 'file')}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {copiedId === 'file' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedId === 'file' ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadSingleFile(activeFile)}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>

                  <pre className="max-h-[580px] flex-1 overflow-auto bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100">
                    {activeFile.content}
                  </pre>
                </>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
