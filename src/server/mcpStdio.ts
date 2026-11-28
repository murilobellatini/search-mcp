import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import 'dotenv/config';
import { createSearchRouterMcpServer } from './mcpServer.ts';

async function main() {
  const server = createSearchRouterMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal stdio MCP server error:', err);
  process.exit(1);
});
