/**
 * Chat types, sample data and the (mock) backend call.
 * ----------------------------------------------------
 * 👉 To connect your real backend, you only need to edit `getAssistantReply`.
 */

/* ───────────── Types ───────────── */

export type Role = "user" | "assistant";

export interface Message {
  id: string;
  role: Role;
  content: string;
  /** true when the backend call failed – the bubble is shown in red */
  isError?: boolean;
}

/* ───────────── Suggestions ───────────── */

/** Prompt suggestions shown on an empty (new) chat. */
export const SUGGESTIONS: { title: string; prompt: string }[] = [
  { title: "Explain a concept", prompt: "Explain machine learning like I'm 10 years old." },
  { title: "Write code", prompt: "Write a JavaScript function to reverse a string." },
  { title: "Plan my day", prompt: "Help me plan a productive day with 3 tasks." },
  { title: "Get ideas", prompt: "Give me 5 creative project ideas for a portfolio." },
];

/* ───────────── Helpers ───────────── */

/** Simple unique id for messages (good enough for UI keys). */
export function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Wait for `ms` milliseconds – only used by the mock reply below. */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const MOCK_REPLIES = [
  "Great question! Here's a short answer:\n\nBreak the problem into small steps, solve each one, and then combine them. That's usually the fastest way forward.",
  "Sure, I can help with that. Could you share a bit more detail so I can give you a more accurate answer?",
  "Here's what I'd suggest:\n\n1. Start simple.\n2. Test as you go.\n3. Improve step by step.\n\nWant me to go deeper into any of these?",
  "Done! Let me know if you'd like me to change the tone, make it shorter, or add more examples.",
];

/**
 * Gets Jarvis's reply for a user message.
 *
 * 🔌 BACKEND: replace the body of this function with your API call, e.g.
 *
 *   const res = await fetch("/api/chat", {
 *     method: "POST",
 *     headers: { "Content-Type": "application/json" },
 *     body: JSON.stringify({ message: userText }),
 *   });
 *   if (!res.ok) throw new Error(`Request failed: ${res.status}`);
 *   const data = await res.json();
 *   return data.reply;
 *
 * Throwing an error here shows a red error bubble in the chat.
 */
export async function getAssistantReply(userText: string): Promise<string> {
  console.debug("[chat] sending to backend:", userText);

  await wait(1200); // fake network delay so the typing animation is visible
  return MOCK_REPLIES[Math.floor(Math.random() * MOCK_REPLIES.length)];
}
