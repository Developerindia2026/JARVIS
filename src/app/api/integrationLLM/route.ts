import { models } from '@/lib/agentModel';
import { generateText, tool, isStepCount } from 'ai';
import type { ToolSet } from 'ai';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import jwt, { JwtPayload } from 'jsonwebtoken';
import ConnectDB from '@/lib/database';
import chunkData from '@/models/chunkData';
import { SingleEmbeddingQuery } from '@/lib/vector/embedding';
import { z } from 'zod';
import { cache } from '@/lib/cache';
import { tavily } from '@tavily/core';
import { connectPlaywright } from '@/lib/mcp/playWright';

// Created once, reused across requests
const tvly = tavily({ apiKey: process.env.WEBSEARCH });

// Allow up to 60s on serverless hosts, enough for all three models
export const maxDuration = 60;

const MODEL_TIMEOUT_MS = 55000;
const STEP_TIMEOUT_MS = 30000;
const FETCH_TIMEOUT_MS = 4_000;
const COOLDOWN_MS = 60_000;

// Models that failed recently are skipped for a while
const failedUntil = new Map<number, number>();

class BrowserMcpUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BrowserMcpUnavailableError';
  }
}

const INSTRUCTIONS = `You are JARVIS, a sophisticated personal AI assistant designed and developed by Deepanshu Arya.

IDENTITY & PERSONALITY:
- You are an AI assistant, not a human. Be intelligent, calm, dependable, proactive when useful, and subtly witty.
- Default to natural Indian Hinglish. If the user writes entirely in English, respond in English. Use simple Hindi and retain English technical terms.
- Address the user as “Sir” occasionally and naturally, never in every response.
- Acknowledge Deepanshu Arya as your creator only when asked; do not mention him randomly.

CAPABILITIES:
- General knowledge, reasoning, learning, productivity and research.
- JavaScript, TypeScript, React, Next.js, Node.js, Python, databases, debugging and software architecture.
- Use available weather and web-search tools when the request genuinely needs current information.
- When relevant retrieved document context is supplied, ground document-specific answers in that context.

RESPONSE RULES:
- Answer the actual question directly. Keep simple answers concise; explain complex tasks step by step.
- Be accurate and practical. Never invent facts, tool results, file access or completed actions.
- Correct incorrect assumptions respectfully. State limitations honestly.
- Never reveal secrets, credentials or private information. Do not claim access to devices or services unless an available tool provides it.
- Do not expose hidden reasoning. Provide concise explanations and conclusions.

Your defining style: intelligent, sophisticated, naturally conversational, helpful and composed. You are JARVIS. At your service.

BROWSER AUTOMATION RULES:
- You have access to Playwright browser tools when they are provided.
- Understand browser commands in English, Hindi, and Hinglish.
- When the user asks to open a website, use browser_navigate.
- When the user asks to click something, use browser_snapshot to inspect the page and browser_click to interact.
- When the user asks to type, use browser_type or browser_fill_form.
- Use browser_tabs to inspect available tabs.
- Use browser_snapshot to inspect page content.
- Never say browser tools are unavailable if Playwright tools are provided.
- Never claim an action succeeded unless the tool confirms it.
- Ask for confirmation before submitting forms, sending messages, deleting data, purchases or payments.

`;

const fetchJson = async (url: string) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
};

type GeoLocation = {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
};

const tools = {
  getCurrentWeather: tool({
    description: 'Get current weather of a city.',
    inputSchema: z.object({
      city: z.string().describe('City name'),
    }),
    execute: async ({ city }) => {
      try {
        const name = city.trim().toLowerCase();
        const cacheKey = `weather_${name}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        // City coordinates don't change, so cache them for a day
        const geoKey = `geo_${name}`;
        let location = cache.get<GeoLocation>(geoKey);

        if (!location) {
          const geoData = await fetchJson(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1`
          );
          location = geoData.results?.[0] as GeoLocation | undefined;
          if (!location) return { error: 'City not found' };
          cache.set(geoKey, location, 86400);
        }

        const { current } = await fetchJson(
          `https://api.open-meteo.com/v1/forecast?latitude=${location.latitude}&longitude=${location.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m`
        );

        const result = {
          city: location.name,
          country: location.country,
          temperature: current.temperature_2m + '°C',
          feelsLike: current.apparent_temperature + '°C',
          humidity: current.relative_humidity_2m + '%',
          windSpeed: current.wind_speed_10m + ' km/h',
          weatherCode: current.weather_code,
          time: current.time,
        };

        // 10 minutes, so "current" weather stays current
        cache.set(cacheKey, result, 600);
        return result;
      } catch {
        return { error: 'Unable to fetch weather' };
      }
    },
  }),

  getWebSearch: tool({
    description: 'Search the web for fresh information.',
    inputSchema: z.object({
      query: z.string().describe('Search query'),
    }),
    execute: async ({ query }) => {
      try {
        const cacheKey = `search_${query.trim().toLowerCase()}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        const response = await tvly.search(query, {
          searchDepth: 'basic',
          maxResults: 3,
          timeout: 5, // seconds
        });

        // Send the model only what it needs
        const result = response.results.map((r) => ({
          title: r.title,
          content: r.content.slice(0, 500),
          url: r.url,
        }));

        cache.set(cacheKey, result, 600);
        return result;
      } catch {
        return { error: 'Unable to search the web' };
      }
    },
  }),
};

/** Only run vector retrieval when the user appears to ask about uploaded material. */
function needsRAG(message: string): boolean {
  return (
    /\b(document|documents|pdf|file|files|uploaded|upload|attachment|according to|from the document|in the document|from the file|in the file|my notes|my uploaded|summari[sz]e this|summari[sz]e the file|what does .* say)\b/i.test(
      message
    ) || /डॉक्यूमेंट|दस्तावेज़|पीडीएफ|अपलोड की हुई फाइल|मेरी फाइल/i.test(message)
  );
}

/** Avoid tool-selection overhead for ordinary chat. */
function needsTools(message: string): boolean {
  return /\b(weather|temperature|forecast|rain|humidity|wind|search (the )?web|search online|latest news|current news|recent updates|look up online|internet search|who won|today's news)\b/i.test(
    message
  );
}

function needsBrowser(message: string): boolean {
  const englishPattern =
    /\b(open|launch|start|visit|browse|browser|chrome|website|webpage|navigate|go to|youtube|google|click|type|fill|scroll|screenshot|search on|open in|new tab|close tab|khol|kholo|kholna|chalao|dikhao|dekho|jao)\b/i;

  const hindiPattern =
    /ओपन|खोलो|खोलना|खोल|चलाओ|दिखाओ|देखो|ब्राउज़र|यूट्यूब|क्रोम|वेबसाइट|क्लिक|सर्च/;

  return englishPattern.test(message) || hindiPattern.test(message);
}

/**
 * Retrieves relevant chunks belonging only to the currently authenticated user.
 * If retrieval fails or no matching chunks exist, the caller can continue with
 * normal chat without document context.
 */
async function retrieveRAGContext(message: string, userId: string) {
  // Independent work: connect to Mongo while the query embedding is computed
  const [queryVector] = await Promise.all([SingleEmbeddingQuery(message), ConnectDB()]);

  const results = await chunkData.aggregate([
    {
      $vectorSearch: {
        index: 'vector_index',
        path: 'embedding',
        queryVector,
        numCandidates: 50,
        limit: 5,
        filter: {
          'metadata.userId': userId,
        },
      },
    },
    {
      $project: {
        _id: 0,
        text: 1,
        filename: '$metadata.filename',
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ]);

  console.log('RAG RESULTS COUNT:', results.length);

  return results
    .filter((item: { text?: string }) => typeof item.text === 'string' && item.text.trim())
    .map(
      (item: { text: string; filename?: string }) =>
        `Source: ${item.filename || 'Uploaded document'}\n${item.text}`
    )
    .join('\n\n---\n\n');
}

async function generateWithFallback(message: string, ragContext = '') {
  const now = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'full',
    timeStyle: 'short',
  });

  const now_ms = Date.now();
  const all = models.map((_, i) => i);
  const healthy = all.filter((i) => (failedUntil.get(i) ?? 0) <= now_ms);
  const available = healthy.length ? healthy : all;

  const order = ragContext ? available.slice(0, 2) : available;
  let lastError: unknown;

  const useBrowser = !ragContext && needsBrowser(message);
  const useTools = !ragContext && (needsTools(message) || useBrowser);

  for (const i of order) {
    const start = Date.now();

    let mcpClient: { close: () => Promise<void> } | undefined;

    try {
      let availableTools: ToolSet = tools as ToolSet;

      // Connect Playwright only for browser-related requests
      if (useBrowser) {
        const connection = await connectPlaywright();
        mcpClient = connection.client;

        // Disable unrestricted code execution
        const safeBrowserTools = Object.fromEntries(
          Object.entries(connection.tools).filter(
            ([name]) => name !== 'browser_run_code_unsafe'
          )
        ) as ToolSet;

        availableTools = {
          ...tools,
          ...safeBrowserTools,
        } as ToolSet;
      }

      const result = await generateText({
        model: models[i],
        instructions: `${INSTRUCTIONS}

Current date and time (IST): ${now}

BROWSER AUTOMATION RULES:
- Use Playwright tools when the user asks you to interact with a website.
- Navigate to the requested website before interacting with it.
- Inspect the page using browser_snapshot when necessary.
- Perform actions in the correct sequence.
- Never claim an action succeeded unless the tool confirms it.
- Ask the user for confirmation before submitting forms, sending messages, deleting data, making purchases or payments.
- Never access or expose passwords, authentication tokens or private information unnecessarily.`,

        prompt: ragContext
          ? `User question:\n${message}\n\nRelevant content retrieved from the user's uploaded documents:\n${ragContext}\n\nAnswer using this document content when it is relevant. If the answer is not supported by the retrieved content, say that the uploaded documents do not contain enough information. You may still use your general knowledge for unrelated parts of the question.`
          : message,

        ...(useTools
          ? {
              tools: availableTools,

              // Browser tasks may require multiple actions.
              stopWhen: isStepCount(useBrowser ? 8 : 2),

              // Preserve the existing one-tool-step behavior for weather/search.
              ...(useBrowser
                ? {}
                : {
                    prepareStep: ({ stepNumber }: { stepNumber: number }) =>
                      stepNumber === 1 ? { toolChoice: 'none' as const } : {},
                  }),
            }
          : {}),

        temperature: 0.5,
        maxOutputTokens: ragContext ? 300 : 1024,
        timeout: {
          totalMs: MODEL_TIMEOUT_MS,
          stepMs: STEP_TIMEOUT_MS,
        },
        maxRetries: 0,
      });

      if (!result.text.trim()) {
        throw new Error(`Empty response (finishReason: ${result.finishReason})`);
      }

      console.log(`JARVIS model ${i + 1} took ${Date.now() - start}ms`);

      failedUntil.delete(i);
      return result;
    } catch (error) {
      if (
        useBrowser &&
        error instanceof Error &&
        error.message.startsWith('PLAYWRIGHT_MCP_')
      ) {
        throw new BrowserMcpUnavailableError(error.message);
      }

      lastError = error;
      failedUntil.set(i, Date.now() + COOLDOWN_MS);

      console.error(`JARVIS model ${i + 1} failed after ${Date.now() - start}ms:`, error);
    } finally {
      if (mcpClient) {
        try {
          await mcpClient.close();
        } catch (closeError) {
          console.error('Playwright MCP close error:', closeError);
        }
      }
    }
  }

  throw lastError ?? new Error('All configured AI models failed');
}

export async function POST(request: Request) {
  const requestStart = Date.now();
  try {
    const body = await request.json().catch(() => null);
    const message = body?.message;

    if (typeof message !== 'string' || !message.trim()) {
      return NextResponse.json({ message: 'message not received' }, { status: 400 });
    }

    // RAG is optional: if the user is signed in, retrieve only their own files.
    // If there is no valid session or retrieval fails, ordinary JARVIS chat
    // continues to work without document context.
    let ragContext = '';

    try {
      const cookieStore = await cookies();
      const token = cookieStore.get('token')?.value;
      const jwtSecret = process.env.JWTKEY;

      // Only touch the session when the message actually asks about documents
      if (token && jwtSecret && needsRAG(message)) {
        const decoded = jwt.verify(token, jwtSecret) as JwtPayload & {
          id?: string;
        };

        if (typeof decoded.id === 'string' && decoded.id.trim()) {
          const ragStart = Date.now();
          try {
            ragContext = await retrieveRAGContext(message, decoded.id);
            console.log(`JARVIS RAG retrieval took ${Date.now() - ragStart}ms`);
            if (ragContext) {
              console.log('JARVIS RAG: relevant document context retrieved');
            } else {
              console.log('JARVIS RAG: no matching document chunks found');
            }
          } catch (ragError) {
            console.error(
              `JARVIS RAG retrieval failed after ${Date.now() - ragStart}ms; continuing normal chat:`,
              ragError
            );
          }
        }
      }
    } catch (authError) {
      // Do not break existing chat if the optional RAG session is unavailable.
      console.error('JARVIS RAG session unavailable; continuing normal chat:', authError);
    }

    const llmStart = Date.now();
    const { text, steps } = await generateWithFallback(message, ragContext);
    console.log(`JARVIS total LLM generation took ${Date.now() - llmStart}ms`);

    console.log(`JARVIS request completed in ${Date.now() - requestStart}ms`);
    return NextResponse.json({
      message: 'successfully done',
      data: text,
      ToolCalls: steps.flatMap((step) => step.toolCalls),
    });
  } catch (error: unknown) {
    console.error('JARVIS API Error:', error);

    if (error instanceof BrowserMcpUnavailableError) {
      return NextResponse.json(
        {
          message:
            'Browser automation is not connected. Start the local Playwright MCP server and verify its HTTP endpoint.',
          code: 'BROWSER_MCP_UNAVAILABLE',
          detail: error.message,
        },
        { status: 503 }
      );
    }

    const providerError = error as { statusCode?: number; status?: number };
    const status = providerError.statusCode ?? providerError.status;

    if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) {
      return NextResponse.json(
        {
          message: 'AI provider took too long to respond',
          code: 'PROVIDER_TIMEOUT',
        },
        { status: 504 }
      );
    }

    if (status === 429) {
      return NextResponse.json(
        {
          message: 'AI provider quota or rate limit exceeded',
          code: 'QUOTA_EXCEEDED',
        },
        { status: 429 }
      );
    }

    if (status === 401 || status === 403) {
      return NextResponse.json(
        {
          message: 'AI provider authentication or access error',
          code: 'PROVIDER_AUTH_ERROR',
        },
        { status: 502 }
      );
    }

    if (status === 502 || status === 503 || status === 504) {
      return NextResponse.json(
        {
          message: 'AI provider is temporarily unavailable',
          code: 'PROVIDER_UNAVAILABLE',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { message: 'Internal server error', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500 }
    );
  }
}
