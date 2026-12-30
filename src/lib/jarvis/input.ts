/** Checks what the page sends to the AI routes. */
import type { ModelMessage } from 'ai';

const MAX_IMAGE_CHARS = 2_000_000;

export function readHistory(value: unknown): ModelMessage[] {
  if (!Array.isArray(value)) return [];
  const messages: ModelMessage[] = [];
  for (const item of value.slice(-12)) {
    if (typeof item?.text !== 'string' || !item.text.trim()) continue;
    const content = item.text.slice(0, 3_000);
    if (item.role === 'user') messages.push({ role: 'user', content });
    else if (item.role === 'assistant') {
      // Some providers reject a conversation that starts with the assistant, but Jarvis may speak first (checkin.ts)
      if (!messages.length) messages.push({ role: 'user', content: '(The user was quiet.)' });
      messages.push({ role: 'assistant', content });
    }
  }
  return messages;
}

/** A JPEG in base64, or undefined. */
export function readImage(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= MAX_IMAGE_CHARS && /^\/9j\/[\w+/]+=*$/.test(value) ? value : undefined;
}
