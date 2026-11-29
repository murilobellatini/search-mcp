/** Which running copy of Search MCP this is, so agents can say where answers come from. */
export function instanceName(env: Record<string, string | undefined> = process.env): string {
  const clean = (env.INSTANCE_NAME ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60);
  return clean || 'search-mcp';
}
