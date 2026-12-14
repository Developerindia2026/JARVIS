import { createMCPClient } from '@ai-sdk/mcp';

export async function connectPlaywright() {
  const client = await createMCPClient({
    transport: {
      type: 'http',
      url: process.env.PLAYWRIGHT_MCP_URL!,
    },
  });
  const tools = await client.tools();

  return { client, tools };
}
