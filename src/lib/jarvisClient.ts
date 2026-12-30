/** Browser side of /api/integrationLLM: reads the reply while it is being written. */
import { locationFor } from './daily/location';
import { deviceInfo, runDeviceCall } from './device/client';
import type { DeviceCall } from './device/protocol';
import type { Report } from './report';
import { lookFor } from './vision/look';

export type HistoryItem = { role: 'user' | 'assistant'; text: string };

type AskOptions = {
  message: string;
  history: HistoryItem[];
  documentId?: string;
  voice?: boolean;
  signal: AbortSignal;
  onText: (text: string) => void;
  onStatus: (text: string) => void;
  onReport: (report: Report) => void;
  /** The browser refused to open this page without a click */
  onBlocked: (url: string) => void;
};

export async function askJarvis({ signal, onText, onStatus, onReport, onBlocked, ...body }: AskOptions): Promise<string> {
  // Uploaded documents are answered from their text
  const vision = body.documentId ? {} : await lookFor(body.message);
  const location = body.documentId ? undefined : await locationFor(body.message);
  signal.throwIfAborted();
  const response = await fetch('/api/integrationLLM', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, vision, location, device: await deviceInfo() }),
    signal,
  });

  if (response.status === 401) {
    window.location.replace('/auth/login');
    throw new Error('Please login again.');
  }
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message || `Request failed (${response.status})`);
  }

  let answer = '';
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as { type: string; text: string; report?: Report };
    if (event.type === 'text') {
      answer += event.text;
      onText(event.text);
    } else if (event.type === 'status') {
      onStatus(event.text);
    } else if (event.type === 'report' && event.report) {
      onReport(event.report);
    } else if (event.type === 'call') {
      // Runs beside the stream: the server waits for the outcome
      void runDeviceCall(event as unknown as DeviceCall, signal, onBlocked);
    } else if (event.type === 'error') {
      throw new Error(event.text);
    }
  };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    lines.forEach(handleLine);
    if (done) break;
  }
  handleLine(buffer);

  if (!answer.trim()) throw new Error('Jarvis returned an empty answer.');
  return answer;
}
