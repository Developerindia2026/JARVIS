import type { ApprovedAction, DeviceCall } from '@/lib/device/protocol';
import { createDevice, readDeviceInfo, runRemoteCommand, type Device } from '@/lib/device/server';
import { runAgent, type AgentEvent } from '@/lib/jarvis/agent';
import { parseConfirmation, parseInstantCommand } from '@/lib/jarvis/commands';
import { captureScreen, loadApps } from '@/lib/jarvis/computer';
import { takePending } from '@/lib/jarvis/confirmations';
import { readHistory, readImage } from '@/lib/jarvis/input';
import { runInstantCommand } from '@/lib/jarvis/instant';
import { isComputerAccessAllowed, isSameOrigin } from '@/lib/jarvis/policy';
import type { TurnContext } from '@/lib/jarvis/tools';
import { wantsNewTab } from '@/lib/mcp/tabs';
import { readPoint } from '@/lib/daily/geo';
import { getSession } from '@/lib/session';
import { retrieveContext } from '@/lib/vector/retrieve';
import type { LookProblem, Vision } from '@/lib/vision/look';

/**
 * POST /api/integrationLLM
 * Body:   { message, history?: { role, text }[], documentId?, voice?, vision?, location?, device? }
 * Answer: one JSON object per line, sent as soon as it is known:
 *   {"type":"status","text":"..."}   what Jarvis is doing
 *   {"type":"text","text":"..."}     next piece of the reply
 *   {"type":"report","report":{...}} popup with news or a report
 *   {"type":"call",...}              action for the user's browser or PC (lib/device)
 *   {"type":"error","text":"..."}
 *
 * Order: waiting confirmation → instant command (no AI) → AI model with tools.
 */

export const maxDuration = 120;

const MAX_MESSAGE_CHARS = 20_000;

/** Said without the AI model, which would otherwise guess what it cannot see. */
const LOOK_PROBLEMS: Record<LookProblem, string> = {
  'camera-blocked':
    'Mujhe camera ki permission nahi mili, Sir. Address bar ke left wale icon par click karke Camera ko Allow kijiye, phir dobara puchiye.',
  'camera-missing':
    'Camera nahi mil raha, Sir. Dekhiye ki wo connected hai aur koi doosri app use nahi kar rahi, phir dobara puchiye.',
  'screen-unavailable':
    'Main aapki screen nahi dekh pa raha, Sir. Upar puzzle button se PC Agent connect kijiye, ya sawaal likh kar bhejiye aur share karne ke liye screen chuniye.',
};

/** The picture from the camera or screen of the user (lib/vision). */
function readVision(value: unknown): Vision {
  const { look, image, problem, drawing } = (value ?? {}) as Vision;
  return {
    look: look === 'camera' || look === 'screen' ? look : undefined,
    image: readImage(image),
    problem: problem === 'camera-blocked' || problem === 'camera-missing' || problem === 'screen-unavailable' ? problem : undefined,
    drawing: typeof drawing === 'string' ? drawing.slice(0, 1_000) : undefined,
  };
}

/** Does the message ask about uploaded material (and not about files on the computer)? */
function asksAboutUploads(message: string): boolean {
  return /\b(?:uploaded|attachment|attached|my notes|(?:the|this|my|is|iss) (?:pdf|document)|(?:pdf|document) (?:me|mein|ke|ka|ki))\b|अपलोड|दस्तावेज़|पीडीएफ/i.test(message);
}

function describeError(error: unknown): string {
  // After several attempts the SDK wraps the real error
  const cause = (error as { lastError?: unknown } | null)?.lastError ?? error ?? {};
  const { statusCode, name } = cause as { statusCode?: number; name?: string };
  if (name === 'TimeoutError' || name === 'AbortError') return 'AI provider took too long to respond.';
  if (statusCode === 429) return 'AI provider quota or rate limit exceeded.';
  if (statusCode === 401 || statusCode === 403) return 'AI provider rejected the API key.';
  if (statusCode && statusCode >= 500) return 'AI provider is temporarily unavailable.';
  return 'Something went wrong while processing the request.';
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return Response.json({ message: 'Forbidden' }, { status: 403 });

  const session = await getSession();
  if (!session) return Response.json({ message: 'Please login first' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) return Response.json({ message: 'message not received' }, { status: 400 });
  if (message.length > MAX_MESSAGE_CHARS) {
    return Response.json({ message: 'Message is too long' }, { status: 413 });
  }

  const documentId = typeof body.documentId === 'string' ? body.documentId : undefined;
  const history = readHistory(body.history);
  const voice = body.voice === true;
  const vision = documentId ? {} : readVision(body.vision);
  const computerAllowed = isComputerAccessAllowed(request, session.email);

  const stopped = new AbortController();
  const signal = AbortSignal.any([request.signal, stopped.signal]);

  async function* answer(device: Device | null): AsyncGenerator<AgentEvent> {
    const turn: TurnContext = {
      userId: session!.id,
      sawUntrustedContent: false,
      confirmation: null,
      newTabAllowed: wantsNewTab(message),
      fullAccess: readDeviceInfo(body.device).fullAccess,
      reports: [],
      location: readPoint(body.location),
    };
    let prompt = message;
    let approvedResult = '';
    const continueWith = ({ summary, result }: ApprovedAction) => {
      approvedResult = result;
      // Command output may contain text written by others
      turn.sawUntrustedContent = true;
      prompt = `I approved this action: ${summary}\n\nIt has already run. Result:\n${result}\n\nTell me the outcome briefly. Continue only if my original request has steps left.`;
    };

    if (computerAllowed) {
      // Read the list of installed apps in the background, ready for "X kholo"
      void loadApps().catch(() => {});

      // Any other message also drops the waiting action
      const pending = takePending(session!.id);
      const decision = pending && !documentId ? parseConfirmation(message) : null;
      if (pending && decision === 'no') {
        yield { type: 'text', text: 'Theek hai Sir, cancel kar diya.' };
        return;
      }
      if (pending && decision === 'yes') {
        yield { type: 'status', text: 'Kaam kar raha hoon' };
        const result = await pending
          .run()
          .catch((error) => `Failed: ${error instanceof Error ? error.message : String(error)}`);
        continueWith({ summary: pending.summary, result });
      }
    } else if (device?.pending) {
      // The action waits in the PC agent; any other message drops it
      const decision = documentId ? null : parseConfirmation(message);
      if (decision === 'yes') yield { type: 'status', text: 'Kaam kar raha hoon' };
      const approved = await device.call<ApprovedAction | null>('confirm', { decision });
      if (decision === 'no') {
        yield { type: 'text', text: 'Theek hai Sir, cancel kar diya.' };
        return;
      }
      if (decision === 'yes') {
        if (!approved) {
          yield { type: 'text', text: 'Wo request purani ho gayi thi, Sir. Kuch nahi kiya; dobara boliye.' };
          return;
        }
        continueWith(approved);
      }
    }

    if (vision.look === 'screen' && !vision.image && computerAllowed) {
      yield { type: 'status', text: 'Screen dekh raha hoon' };
      vision.image = await captureScreen().catch((error) => {
        console.error('[jarvis] Screen capture failed:', error);
        vision.problem = 'screen-unavailable';
        return undefined;
      });
    } else if (vision.image) {
      yield { type: 'status', text: 'Dekh raha hoon' };
    }

    if (!approvedResult && vision.look && !vision.image) {
      yield { type: 'text', text: LOOK_PROBLEMS[vision.problem ?? (vision.look === 'screen' ? 'screen-unavailable' : 'camera-missing')] };
      return;
    }

    if (!approvedResult && !documentId && !vision.look) {
      const command = parseInstantCommand(message);
      const reply =
        command &&
        (await (device && command.type !== 'time' && command.type !== 'date'
          ? runRemoteCommand(command, message, device)
          : runInstantCommand(command, computerAllowed)
        ).catch((error) => {
          console.error('[jarvis] Instant command failed, asking the AI model:', error);
          return null;
        }));
      if (reply) {
        yield { type: 'text', text: reply };
        return;
      }
    }

    let documentContext = '';
    if (!approvedResult && (documentId || (!vision.look && asksAboutUploads(message)))) {
      yield { type: 'status', text: 'Document padh raha hoon' };
      try {
        documentContext = await retrieveContext(message, session!.id, documentId);
      } catch (error) {
        console.error('[jarvis] Document search failed:', error);
        if (documentId) throw error;
      }
    }

    try {
      yield* runAgent({ message: prompt, history, documentContext, vision, computerAllowed, device, voice, turn, signal });
    } catch (error) {
      if (!approvedResult) throw error;
      // The action did run, so its result must not get lost
      yield { type: 'text', text: approvedResult };
    }
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AgentEvent | DeviceCall | { type: 'error'; text: string }) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      const device = computerAllowed ? null : createDevice(readDeviceInfo(body.device), session.id, send, signal);
      try {
        for await (const event of answer(device)) send(event);
      } catch (error) {
        console.error('[jarvis] Request failed:', error);
        send({ type: 'error', text: describeError(error) });
      } finally {
        try {
          controller.close();
        } catch {
          // The browser has already disconnected
        }
      }
    },
    cancel() {
      stopped.abort();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
