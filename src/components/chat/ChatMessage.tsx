import type { Message } from "@/lib/chat";

/** Small round Jarvis avatar used next to assistant messages. */
function JarvisAvatar() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_30%,#22a77d,#05392b)] shadow-md shadow-emerald-900/20">
      <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.7)]" />
    </span>
  );
}

/** One chat bubble. User messages sit on the right (dark green), Jarvis on the left (light grey). */
export default function ChatMessage({ message }: { message: Message }) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="flex animate-fade-up justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-[#073d2e] px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-white shadow-md shadow-emerald-900/15 sm:max-w-[75%]">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex animate-fade-up items-start gap-3">
      <JarvisAvatar />
      <div
        className={`max-w-[85%] min-w-0 rounded-2xl rounded-tl-md px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%] ${
          message.isError ? "border border-red-200 bg-red-50 text-red-700" : "bg-slate-100 text-slate-800"
        }`}
      >
        {message.content}
      </div>
    </div>
  );
}

/** Three bouncing dots shown while waiting for Jarvis's reply. */
export function TypingIndicator() {
  return (
    <div className="flex animate-fade-up items-center gap-3" aria-label="Jarvis is typing">
      <JarvisAvatar />
      <div className="flex gap-1 rounded-2xl rounded-tl-md bg-slate-100 px-4 py-3.5">
        <span className="h-2 w-2 animate-typing rounded-full bg-emerald-700" />
        <span className="h-2 w-2 animate-typing rounded-full bg-emerald-700 [animation-delay:150ms]" />
        <span className="h-2 w-2 animate-typing rounded-full bg-emerald-700 [animation-delay:300ms]" />
      </div>
    </div>
  );
}
