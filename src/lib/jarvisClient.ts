/** Browser side of /api/integrationLLM: reads the reply while it is being written. */
import type { Report } from './report';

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
};

export async function askJarvis({ signal, onText, onStatus, onReport, ...body }: AskOptions): Promise<string> {
  const response = await fetch('/api/integrationLLM', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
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
