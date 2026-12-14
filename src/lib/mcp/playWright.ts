import { createMCPClient } from '@ai-sdk/mcp';
import type { ToolSet } from 'ai';

/**
 * The Playwright MCP server must be running separately.
 *
 * Recommended server command:
 * npx -y @playwright/mcp@latest --extension --profile-dir-name="Profile 1" --port 8931 --host 127.0.0.1
 *
 * .env.local:
 * PLAYWRIGHT_MCP_URL=http://127.0.0.1:8931/mcp
 */
const DEFAULT_MCP_URL = 'http://127.0.0.1:8931/mcp';

type PlaywrightMcpClient = Awaited<ReturnType<typeof createMCPClient>>;

export async function connectPlaywright(): Promise<{
  client: PlaywrightMcpClient;
  tools: ToolSet;
}> {
  const configuredUrl = process.env.PLAYWRIGHT_MCP_URL?.trim();
  const rawUrl = configuredUrl || DEFAULT_MCP_URL;

  let mcpUrl: URL;

  try {
    mcpUrl = new URL(rawUrl);
  } catch {
    throw new Error(
      `PLAYWRIGHT_MCP_INVALID_URL: "${rawUrl}" is not a valid URL. ` +
        'Set PLAYWRIGHT_MCP_URL=http://127.0.0.1:8931/mcp in .env.local.'
    );
  }

  if (mcpUrl.protocol !== 'http:' && mcpUrl.protocol !== 'https:') {
    throw new Error(
      'PLAYWRIGHT_MCP_INVALID_PROTOCOL: PLAYWRIGHT_MCP_URL must start with http:// or https://.'
    );
  }

  if (mcpUrl.username || mcpUrl.password) {
    throw new Error('PLAYWRIGHT_MCP_INVALID_URL: Do not put credentials in PLAYWRIGHT_MCP_URL.');
  }

  let client: PlaywrightMcpClient | undefined;

  try {
    client = await createMCPClient({
      transport: {
        type: 'http',
        url: mcpUrl.toString(),
      },
    });

    // This performs the MCP protocol handshake and retrieves the server tools.
    // Do not test this endpoint with a plain browser GET request: /mcp expects
    // MCP protocol messages, so a plain GET may correctly return HTTP 400.
    const mcpTools = await client.tools();
    const browserToolNames = Object.keys(mcpTools).filter((name) => name.startsWith('browser_'));

    if (browserToolNames.length === 0) {
      throw new Error(
        'PLAYWRIGHT_MCP_NO_BROWSER_TOOLS: The MCP server responded, but it did not expose any browser_* tools. ' +
          'Confirm that the server was started with --extension and that the installed package is @playwright/mcp.'
      );
    }

    console.info(`[Playwright MCP] Connected: ${mcpUrl.toString()}`);
    console.info(
      `[Playwright MCP] Browser tools available (${browserToolNames.length}): ${browserToolNames.join(', ')}`
    );

    return {
      client,
      tools: mcpTools as ToolSet,
    };
  } catch (error) {
    if (client) {
      try {
        await client.close();
      } catch (closeError) {
        console.error('[Playwright MCP] Error while closing failed client:', closeError);
      }
    }

    if (error instanceof Error && error.message.startsWith('PLAYWRIGHT_MCP_')) {
      throw error;
    }

    const detail = error instanceof Error ? error.message : String(error);

    console.error(`[Playwright MCP] Could not connect to ${mcpUrl.toString()}:`, error);

    throw new Error(
      'PLAYWRIGHT_MCP_CONNECTION_FAILED: Could not complete the MCP handshake with ' +
        `${mcpUrl.toString()}. ${detail} ` +
        'Check that the Playwright MCP terminal is still running, that its port/host match PLAYWRIGHT_MCP_URL, ' +
        'and that the Chrome extension is installed and connected.'
    );
  }
}
