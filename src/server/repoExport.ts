import fs from 'node:fs';
import path from 'node:path';
import type { RepoFileEntry } from '../shared/types.ts';

interface AllowlistedRepoFile {
  path: string;
  title: string;
  language: RepoFileEntry['language'];
  description: string;
}

const REPO_FILE_ALLOWLIST: AllowlistedRepoFile[] = [
  {
    path: 'README.md',
    title: 'README.md',
    language: 'markdown',
    description: 'Repository overview, API specification, MCP capabilities, and setup guide.',
  },
  {
    path: 'LICENSE',
    title: 'LICENSE (MIT)',
    language: 'markdown',
    description: 'Open-source MIT license attributed to Murilo Bellatini.',
  },
  {
    path: 'AGENTS.md',
    title: 'AGENTS.md',
    language: 'markdown',
    description: 'Collaboration rules, commands, and safety boundaries for AI coding agents.',
  },
  {
    path: 'CONTRIBUTING.md',
    title: 'CONTRIBUTING.md',
    language: 'markdown',
    description: 'Guide for human contributors adding new free-knowledge adapters.',
  },
  {
    path: 'SECURITY.md',
    title: 'SECURITY.md',
    language: 'markdown',
    description: 'Security boundaries, SSRF posture, and vulnerability reporting policy.',
  },
  {
    path: 'CITATION.cff',
    title: 'CITATION.cff',
    language: 'yaml',
    description: 'Open-knowledge citation metadata in Citation File Format (CFF 1.2.0).',
  },
  {
    path: 'public/llms.txt',
    title: 'public/llms.txt',
    language: 'markdown',
    description: 'Standard AI-readable endpoint and tool directory (/llms.txt).',
  },
  {
    path: '.github/ISSUE_TEMPLATE/adapter-request.md',
    title: 'Adapter Issue Template',
    language: 'markdown',
    description: 'GitHub template for proposing new free public API sources.',
  },
  {
    path: '.github/PULL_REQUEST_TEMPLATE.md',
    title: 'Pull Request Template',
    language: 'markdown',
    description: 'PR verification checklist for human and AI contributors.',
  },
  {
    path: 'deploy/self-host/docker-compose.yml',
    title: 'Docker Compose Stack',
    language: 'yaml',
    description: 'Runs Search MCP (:8000) alongside SearXNG (:8080) with JSON API enabled.',
  },
  {
    path: 'deploy/self-host/Dockerfile',
    title: 'Multi-Arch Dockerfile',
    language: 'dockerfile',
    description: 'Node 22 Alpine image supporting arm64 and x86_64 servers.',
  },
  {
    path: 'deploy/self-host/searxng/settings.yml',
    title: 'SearXNG settings.yml',
    language: 'yaml',
    description: 'Enables html + json formats under search.formats for the web adapter.',
  },
  {
    path: 'deploy/self-host/install.sh',
    title: 'Linux Server Installer',
    language: 'bash',
    description: 'Idempotent native installer for Node 22, build, .env, and systemd unit.',
  },
  {
    path: 'deploy/self-host/systemd/search-mcp.service',
    title: 'systemd Unit File',
    language: 'ini',
    description: 'Keeps Search MCP running persistently on port 8000.',
  },
  {
    path: 'deploy/self-host/mcp-client-config.json',
    title: 'MCP Client Config',
    language: 'json',
    description: 'Paste into Claude Desktop, Cursor, or OpenCode to connect.',
  },
  {
    path: 'server.ts',
    title: 'Search MCP Server Entrypoint',
    language: 'typescript',
    description: 'Serves /search, /mcp (Streamable HTTP), /sse, and the Search MCP UI.',
  },
  {
    path: 'src/server/searchRouter.ts',
    title: 'Search Router Engine',
    language: 'typescript',
    description: 'Auto-routing rules, 5s per-source timeouts, TTL cache, and 9 free API adapters.',
  },
  {
    path: 'src/server/mcpServer.ts',
    title: 'MCP Tool & Resource Registry',
    language: 'typescript',
    description: 'Registers search_knowledge, wikipedia_summary, wikidata_sparql, and playbook resources.',
  },
  {
    path: 'src/server/openapiSpec.ts',
    title: 'OpenAPI 3.1 Specification',
    language: 'typescript',
    description: 'Generates the live /openapi.json schema consumed by the Swagger UI.',
  },
  {
    path: 'src/server/mcpStdio.ts',
    title: 'MCP Stdio Transport',
    language: 'typescript',
    description: 'Standalone stdio server for local CLI MCP clients.',
  },
  {
    path: '.env.example',
    title: 'Environment Template',
    language: 'env',
    description: 'Configuration placeholders for PORT, SEARXNG_URL, WIKIMEDIA_CONTACT_EMAIL, and cache TTL.',
  },
];

const DEPLOY_FILE_ALLOWLIST: AllowlistedRepoFile[] = REPO_FILE_ALLOWLIST.filter(
  (item) => item.path.startsWith('deploy/self-host/') || item.path === '.env.example'
);

function readAllowlistedFiles(allowlist: AllowlistedRepoFile[]): RepoFileEntry[] {
  const rootDir = path.resolve(process.cwd());
  const entries: RepoFileEntry[] = [];

  for (const spec of allowlist) {
    const resolved = path.resolve(rootDir, spec.path);
    if (!resolved.startsWith(rootDir + path.sep)) {
      continue;
    }
    try {
      const content = fs.readFileSync(resolved, 'utf8');
      entries.push({
        ...spec,
        content,
      });
    } catch {
      // Skip unreadable optional file
    }
  }

  return entries;
}

export function getRepoFilesSnapshot(): RepoFileEntry[] {
  return readAllowlistedFiles(REPO_FILE_ALLOWLIST);
}

export function getDeployFilesSnapshot(): RepoFileEntry[] {
  return readAllowlistedFiles(DEPLOY_FILE_ALLOWLIST);
}

