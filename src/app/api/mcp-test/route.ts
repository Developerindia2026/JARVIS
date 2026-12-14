import { connectPlaywright } from '@/lib/mcp/playWright';

export async function GET() {
  let client;

  try {
    const connection = await connectPlaywright();
    client = connection.client;

    const toolNames = Object.keys(connection.tools);

    return Response.json({
      success: true,
      message: 'Playwright MCP connected!',
      totalTools: toolNames.length,
      tools: toolNames,
    });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Connection failed',
      },
      { status: 500 }
    );
  } finally {
    await client?.close();
  }
}
