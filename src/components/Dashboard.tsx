'use client';

// ============================================================
// 1. IMPORTS
// ============================================================

import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { display } from '@/lib/fonts';
import axios from 'axios';
import { CameraButton, CameraPreview } from './CameraView';
import InstallApp from './InstallApp';
import JarvisVoice, { type VoiceHandle } from './wakeJarvis';
import Scheduler from './Scheduler';
import ExtensionPrompt from './ExtensionPrompt';
import { ArrowUp, ExternalLink, FileText, LogOut, Plus, UserRound } from 'lucide-react';
import type { WidgetPhase } from './JarvisWidget';
import HudCore from './hud/HudCore';
import { LeftPanels, RightPanels, type LogEntry } from './hud/HudPanels';
import ReportDialog from './hud/ReportDialog';
import type { Report } from '@/lib/report';
import type { ScheduleItem } from '@/lib/schedule/time';
import FileUpload from './fileUpload';
import { getGreeting } from '@/lib/greeting';
import { isAgentEnabled } from '@/lib/device/client';
import { checkIn } from '@/lib/checkin';
import { camera } from '@/lib/vision/camera';
import { askJarvis, type HistoryItem } from '@/lib/jarvisClient';
// ============================================================
// 2. STATIC DATA
// ============================================================

const PLAN = 'Free plan';

const PHASE_LABEL: Record<WidgetPhase, string> = {
  off: 'Online',
  listening: 'Sun raha hoon',
  processing: 'Kaam kar raha hoon',
  speaking: 'Bol raha hoon',
};

const SUGGESTIONS = [
  {
    title: 'Aaj ki news',
    prompt: 'Aaj ki India ki top headlines dikhao',
  },
  {
    title: 'Report banao',
    prompt: 'React aur Vue ki comparison report banao',
  },
  {
    title: 'Plan my day',
    prompt: 'Help me plan a productive day with 3 tasks.',
  },
  {
    title: 'Get ideas',
    prompt: 'Give me 5 creative project ideas for a portfolio.',
  },
];

// ============================================================
// 3. TYPES
// ============================================================

type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  report?: Report;
  /** A page the browser did not open by itself */
  link?: string;
};

// Render common Markdown patterns without adding another package.
function renderInline(text: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  return text
    .split(tokenPattern)
    .filter(Boolean)
    .map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={index} className="font-semibold text-cyan-50">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={index}
            className="rounded-md bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[0.88em] text-cyan-300"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }
      return <Fragment key={index}>{part}</Fragment>;
    });
}

function FormattedMessage({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let code: string[] = [];
  let inCode = false;
  let codeLanguage = '';

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(
        <p key={`p-${blocks.length}`} className="mb-3 last:mb-0">
          {paragraph.map((line, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {renderInline(line)}
            </Fragment>
          ))}
        </p>
      );
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="mb-3 list-disc space-y-1 pl-5 last:mb-0">
          {list.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      list = [];
    }
  };

  lines.forEach((line) => {
    if (line.trim().startsWith('```')) {
      if (!inCode) {
        flushParagraph();
        flushList();
        inCode = true;
        codeLanguage = line.trim().slice(3).trim();
      } else {
        blocks.push(
          <div
            key={`code-${blocks.length}`}
            className="mb-3 min-w-0 overflow-hidden rounded-xl border border-cyan-400/20 bg-[#030b10] last:mb-0"
          >
            {codeLanguage && (
              <div className="border-b border-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-200/60">
                {codeLanguage}
              </div>
            )}
            <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-6 text-cyan-50 sm:p-4 sm:text-[13px]">
              <code>{code.join('\n')}</code>
            </pre>
          </div>
        );
        code = [];
        codeLanguage = '';
        inCode = false;
      }
      return;
    }
    if (inCode) {
      code.push(line);
      return;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      return;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const Tag = heading[1].length === 1 ? 'h2' : heading[1].length === 2 ? 'h3' : 'h4';
      blocks.push(
        <Tag
          key={`h-${blocks.length}`}
          className="mb-2 mt-4 text-base font-bold text-cyan-50 first:mt-0 sm:text-lg"
        >
          {renderInline(heading[2])}
        </Tag>
      );
      return;
    }
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.+)$/);
    if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
      return;
    }
    flushList();
    paragraph.push(line);
  });

  if (inCode) {
    blocks.push(
      <div key={`code-${blocks.length}`} className="mb-3 overflow-hidden rounded-xl bg-[#030b10]">
        <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-6 text-cyan-50 sm:p-4 sm:text-[13px]">
          <code>{code.join('\n')}</code>
        </pre>
      </div>
    );
  }
  flushParagraph();
  flushList();
  return (
    <div className="min-w-0 text-sm leading-7 text-cyan-100 [overflow-wrap:anywhere] sm:text-[15px]">
      {blocks}
    </div>
  );
}

// ============================================================
// 5. DASHBOARD COMPONENT
// ============================================================

export default function Dashboard() {
  // ----------------------------------------------------------
  // 5.1 STATE MANAGEMENT
  // ----------------------------------------------------------

  // INPUT: Text currently typed by the user.
  const [input, setInput] = useState('');

  // USER: Name of the signed-in user, loaded from MongoDB via /api/greet.
  const [userName, setUserName] = useState('');
  // GREETING: Based on the user's local time, so it is set in the browser.
  const [greeting, setGreeting] = useState('Hello');

  useEffect(() => {
    const controller = new AbortController();

    axios
      .get<{ data?: string }>('/api/greet', { signal: controller.signal })
      .then((response) => {
        setGreeting(getGreeting());
        setUserName(response.data.data ?? '');
      })
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setGreeting(getGreeting());
        // Token missing, expired or user deleted: go back to login
        if (axios.isAxiosError(error) && [401, 404].includes(error.response?.status ?? 0)) {
          window.location.replace('/auth/login');
          return;
        }
        console.error('[greet] could not load the user name:', error);
      });

    return () => controller.abort();
  }, []);

  // CHAT OUTPUT: Stores both user and assistant messages.
  const [messages, setMessages] = useState<Message[]>([]);

  // STATUS: True while Jarvis is preparing a response.
  const [isTyping, setIsTyping] = useState(false);
  const [status, setStatus] = useState('Thinking');

  // HUD: reactor state, side panels and the report popup
  const [phase, setPhase] = useState<WidgetPhase>('off');
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [openReport, setOpenReport] = useState<Report | null>(null);
  const addLog = useCallback((text: string) => {
    const time = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
    setLog((previous) => [{ id: crypto.randomUUID(), time, text }, ...previous].slice(0, 14));
  }, []);

  //file upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // ----------------------------------------------------------
  // 5.2 REFS
  // ----------------------------------------------------------

  // Automatically scroll to the latest message.
  const bottomRef = useRef<HTMLDivElement>(null);

  // Prevent duplicate requests and keep the voice callback stable.
  const isTypingRef = useRef(false);

  // Lets "New chat" discard a reply that is still on its way.
  const chatIdRef = useRef(0);

  // Conversation sent with every request, so Jarvis remembers what was said.
  const historyRef = useRef<HistoryItem[]>([]);

  // The running request, so "New chat" can stop it.
  const requestRef = useRef<AbortController | null>(null);

  // ----------------------------------------------------------
  // 5.3 DERIVED VALUES
  // ----------------------------------------------------------

  // Show greeting and suggestions when there are no messages.
  const isEmpty = messages.length === 0;
  const lastReply = messages.at(-1)?.role === 'assistant' ? messages.at(-1)!.text.replace(/[*`#]/g, '').slice(0, 200) : '';

  // Enable send button only when input has text and Jarvis is idle.
  const canSend = (input.trim().length > 0 || selectedFile !== null) && !isTyping;

  // ----------------------------------------------------------
  // 5.4 AUTO SCROLL
  // ----------------------------------------------------------

  useEffect(() => {
    if (messages.length === 0) return;
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    });
  }, [messages, isTyping]);

  // ==========================================================
  // 6. CHAT FUNCTIONS
  // ==========================================================

  // ----------------------------------------------------------
  // 6.1 SEND MESSAGE + API RESPONSE
  // ----------------------------------------------------------

  const sendMessage = useCallback(
    async (
      text: string,
      attachment?: File | null,
      // Set by the voice component: called with each piece of the reply
      onVoiceText?: (text: string) => void
    ): Promise<string | null> => {
      const messageText = text.trim();

      if ((!messageText && !attachment) || isTypingRef.current) {
        return null;
      }

      isTypingRef.current = true;
      const chatId = chatIdRef.current;
      const controller = new AbortController();
      requestRef.current = controller;
      const question = messageText || 'Analyse the uploaded document.';
      const replyId = crypto.randomUUID();
      let reply = '';
      let report: Report | undefined;
      let link: string | undefined;

      // Adds the reply bubble on the first piece, then keeps updating it
      const showReply = (replyText: string) =>
        setMessages((previous) =>
          previous.some((message) => message.id === replyId)
            ? previous.map((message) =>
                message.id === replyId ? { ...message, text: replyText, report, link } : message
              )
            : [...previous, { id: replyId, role: 'assistant', text: replyText, report, link }]
        );

      setMessages((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          role: 'user',
          text: attachment
            ? `${messageText || 'Please analyse this document'}\n\n📎 ${attachment.name}`
            : messageText,
        },
      ]);

      setInput('');
      setStatus('Thinking');
      setIsTyping(true);

      try {
        let documentId: string | undefined;

        // Upload document first
        if (attachment) {
          const formData = new FormData();
          formData.append('file', attachment);
          setStatus('Uploading document');

          const uploadResponse = await axios.post('/api/rag/upload', formData, {
            signal: controller.signal,
          });

          documentId = uploadResponse.data.documentId;
        }

        await askJarvis({
          message: question,
          history: historyRef.current,
          documentId,
          voice: Boolean(onVoiceText),
          signal: controller.signal,
          onStatus: (value) => {
            if (chatId !== chatIdRef.current) return;
            setStatus(value);
            addLog(value);
          },
          onReport: (value) => {
            if (chatId !== chatIdRef.current) return;
            report = value;
            showReply(reply);
            setOpenReport(value);
          },
          onBlocked: (url) => {
            if (chatId !== chatIdRef.current) return;
            link = url;
            showReply(reply);
          },
          onText: (piece) => {
            if (chatId !== chatIdRef.current) return;
            reply += piece;
            showReply(reply);
            onVoiceText?.(piece);
          },
        });

        if (chatId !== chatIdRef.current) return null;
        addLog('Jawab taiyaar');
        historyRef.current = [
          ...historyRef.current,
          { role: 'user' as const, text: question },
          { role: 'assistant' as const, text: reply },
        ].slice(-12);
        if (attachment) setSelectedFile(null);

        return reply;
      } catch (error) {
        // "New chat" cancels the running request on purpose
        if (chatId !== chatIdRef.current) return null;
        console.error('JARVIS API error:', error);

        const errorMessage = axios.isAxiosError(error)
          ? error.response?.data?.message || error.message
          : error instanceof Error
            ? error.message
            : 'Something went wrong.';

        // Keep the part that already arrived
        showReply(
          `${reply ? `${reply}\n\n` : ''}Sorry, I couldn't process your request.\n\nError: ${errorMessage}`
        );

        return null;
      } finally {
        if (chatId === chatIdRef.current) {
          isTypingRef.current = false;
          setIsTyping(false);
        }
      }
    },
    [addLog]
  );

  // Voice commands use the same chat, without the attached file.
  const sendVoiceMessage = useCallback(
    (text: string, onText: (text: string) => void) => sendMessage(text, null, onText),
    [sendMessage]
  );

  // Inside the Windows app there is nothing to install
  const [desktopApp, setDesktopApp] = useState(false);

  // Jarvis sees while it listens
  const onVoiceActive = useCallback((active: boolean) => {
    if (active) void camera.begin();
    else camera.end();
  }, []);
  useEffect(() => () => camera.end(), []);

  // Jarvis speaks first when the user stays quiet. It becomes part of the chat, so an answer makes sense.
  const onQuiet = useCallback((count: number, signal: AbortSignal) => checkIn(count, historyRef.current, signal), []);
  const onCheckin = useCallback((text: string) => {
    setMessages((previous) => [...previous, { id: crypto.randomUUID(), role: 'assistant', text }]);
    historyRef.current = [...historyRef.current, { role: 'assistant' as const, text }].slice(-12);
  }, []);

  // Reminders and scheduled tasks (see Scheduler)
  const voiceRef = useRef<VoiceHandle>(null);
  const announce = useCallback((text: string) => voiceRef.current?.announce(text) ?? false, []);

  // A task that is due waits here until the running request is finished
  const [dueCommands, setDueCommands] = useState<string[]>([]);
  const queueCommand = useCallback(
    (command: string) => setDueCommands((previous) => [...previous, command]),
    []
  );
  const nextCommand = dueCommands[0];
  useEffect(() => {
    if (!nextCommand || isTyping) return;
    // The timer is cancelled when React runs this effect twice
    const timer = setTimeout(() => {
      setDueCommands((previous) => previous.slice(1));
      void sendMessage(nextCommand).then((reply) => {
        if (reply) announce(reply);
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [announce, isTyping, nextCommand, sendMessage]);

  // ----------------------------------------------------------
  // 6.2 FORM SUBMISSION
  // ----------------------------------------------------------

  // Stays on top of other tabs and shows what Jarvis is doing. The browser allows it only
  // during a click or key press, and only one window per press: without the PC agent
  // that one is needed for the page the user may be asking for.
  const showWidget = () => {
    if (isAgentEnabled() || location.hostname === 'localhost') voiceRef.current?.showWidget();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSend) showWidget();
    void sendMessage(input, selectedFile);
  };

  // ----------------------------------------------------------
  // 6.3 KEYBOARD HANDLING
  // ----------------------------------------------------------

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();

      // Submit the form using Enter
      event.currentTarget.form?.requestSubmit();
    }
  }

  // ----------------------------------------------------------
  // 6.4 NEW CHAT
  // ----------------------------------------------------------

  function startNewChat() {
    // Reset all chat-related states.
    chatIdRef.current += 1;
    requestRef.current?.abort();
    historyRef.current = [];
    isTypingRef.current = false;
    setSelectedFile(null);
    setMessages([]);
    setOpenReport(null);
    setInput('');
    setIsTyping(false);
  }

  const handleLogout = async () => {
    try {
      await axios.post(`/api/auth/logout`);
      // Full navigation so the proxy sees the cleared cookie (a cached
      // client-side route could otherwise bounce back to the dashboard).
      window.location.replace(`/auth/login`);
    } catch (error) {
      console.log(error);
      alert(`internal server errror`);
    }
  };

  // ==========================================================
  // 7. UI
  // ==========================================================

  return (
    <div className={`${display.variable} hud relative flex h-dvh min-h-0 flex-col overflow-hidden text-cyan-50`}>
      {/* HEADER */}
      <header className="relative z-20 flex shrink-0 items-center justify-between gap-3 border-b border-cyan-400/20 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <HudCore phase={phase} className="w-9 shrink-0" />
          <div className="min-w-0">
            <p className="font-[family-name:var(--font-display)] text-base font-bold leading-tight tracking-[0.18em]">JARVIS</p>
            <p role="status" className="truncate font-mono text-[11px] text-cyan-300">
              {isTyping ? status : PHASE_LABEL[phase]}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button type="button" onClick={startNewChat} aria-label="New chat" title="New chat" className="hud-icon-button">
            <Plus size={18} />
          </button>
          {!desktopApp && <InstallApp className="hud-icon-button" />}
          <CameraButton />
          <ExtensionPrompt onDesktopApp={setDesktopApp} />
          <Scheduler onItemsChange={setSchedules} onAnnounce={announce} onCommand={queueCommand} />

          <details className="group relative">
            <summary
              aria-label="Account"
              className="hud-icon-button cursor-pointer list-none font-mono text-sm font-bold [&::-webkit-details-marker]:hidden"
            >
              {userName.charAt(0).toUpperCase() || <UserRound size={17} />}
            </summary>
            <div className="hud-frame absolute right-0 z-50 mt-2 w-56 p-3">
              <p className="truncate text-sm font-semibold">{userName}</p>
              <p className="text-xs text-cyan-200/60">{PLAN}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="mt-3 flex w-full items-center gap-2 border border-cyan-400/20 px-3 py-2 text-sm transition hover:border-red-400/50 hover:text-red-300"
              >
                <LogOut size={15} /> Log out
              </button>
            </div>
          </details>
        </div>
      </header>

      <div className="relative z-10 h-0.5 shrink-0 overflow-hidden">{isTyping && <div className="hud-scan" />}</div>

      <div className="relative z-10 flex min-h-0 flex-1">
        <aside className="hidden w-64 shrink-0 flex-col gap-3 overflow-y-auto p-4 pr-0 xl:flex">
          <LeftPanels />
        </aside>

        <main className="relative flex min-w-0 flex-1 flex-col">
          <CameraPreview />
          {/* The reactor stays behind the conversation */}
          {!isEmpty && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-15">
              <HudCore phase={phase} className="w-[min(70vh,90%)]" />
            </div>
          )}

          <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-3 py-4 sm:px-6 sm:py-6">
              {isEmpty ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-5 sm:gap-7">
                  <HudCore phase={phase} className="w-[min(38dvh,72vw)] [@media(max-height:480px)]:hidden" />

                  <div className="jv-in text-center">
                    <h1 className="break-words font-[family-name:var(--font-display)] text-2xl font-bold sm:text-4xl">
                      {greeting}
                      {userName ? ', ' : ''}
                      <span className="text-cyan-300">{userName}</span>
                    </h1>
                    <p className="mt-2 text-sm text-cyan-200/60">Mic dabaiye aur boliye, ya neeche likhiye.</p>
                  </div>

                  <div className="grid w-full grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4 xl:grid-cols-2 2xl:grid-cols-4">
                    {SUGGESTIONS.map((suggestion, index) => (
                      <button
                        key={suggestion.title}
                        type="button"
                        onClick={() => {
                          showWidget();
                          void sendMessage(suggestion.prompt);
                        }}
                        style={{ animationDelay: `${150 + index * 70}ms` }}
                        className="jv-in border border-cyan-400/20 border-l-2 border-l-cyan-400 bg-cyan-400/5 p-3 text-left transition hover:bg-cyan-400/15"
                      >
                        <span className="block text-sm font-semibold">{suggestion.title}</span>
                        <span className="mt-0.5 line-clamp-2 block text-xs text-cyan-200/60">{suggestion.prompt}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {messages.map((message) =>
                    message.role === 'user' ? (
                      <div key={message.id} className="jv-in flex justify-end">
                        <p className="min-w-0 max-w-[88%] whitespace-pre-wrap bg-cyan-700 px-4 py-2.5 text-sm leading-relaxed text-white [overflow-wrap:anywhere] sm:max-w-[78%] sm:text-base">
                          {message.text}
                        </p>
                      </div>
                    ) : (
                      <div key={message.id} className="jv-in min-w-0 border-l-2 border-cyan-400 bg-[#04131a]/90 px-4 py-3 sm:max-w-[88%] sm:px-5 sm:py-4">
                        {message.text && <FormattedMessage text={message.text} />}
                        {message.link && (
                          <a
                            href={message.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-3 flex w-fit max-w-full items-center gap-2 border border-cyan-400/40 px-3 py-2 text-sm text-cyan-300 transition hover:bg-cyan-400/15"
                          >
                            <ExternalLink size={16} className="shrink-0" />
                            <span className="truncate">{new URL(message.link).hostname} kholo</span>
                          </a>
                        )}
                        {message.report && (
                          <button
                            type="button"
                            onClick={() => setOpenReport(message.report ?? null)}
                            className="mt-3 flex max-w-full items-center gap-2 border border-cyan-400/40 px-3 py-2 text-left text-sm text-cyan-300 transition hover:bg-cyan-400/15"
                          >
                            <FileText size={16} className="shrink-0" />
                            <span className="truncate">{message.report.title}</span>
                          </button>
                        )}
                      </div>
                    )
                  )}

                  {isTyping && (
                    <div className="jv-in flex items-center gap-3">
                      <HudCore phase="processing" className="w-12 shrink-0" />
                      <span className="hud-callout">{status}</span>
                    </div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* INPUT */}
          <form
            onSubmit={handleSubmit}
            className="relative mx-auto w-full max-w-3xl shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4"
          >
            <div className="flex w-full min-w-0 items-end gap-1.5 border border-cyan-400/30 bg-[#04131a] p-2 transition focus-within:border-cyan-400 sm:gap-2">
              <FileUpload file={selectedFile} onFileChange={setSelectedFile} />
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask Jarvis anything..."
                aria-label="Message Jarvis"
                className="field-sizing-content max-h-40 min-h-6 min-w-0 flex-1 resize-none bg-transparent py-2 text-base outline-none placeholder:text-cyan-200/50"
              />
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-[#02141b] transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-cyan-400/15 disabled:text-cyan-200/50"
              >
                <ArrowUp size={18} />
              </button>
              <JarvisVoice
                ref={voiceRef}
                busy={isTyping}
                taskStatus={status}
                lastReply={lastReply}
                onPhaseChange={setPhase}
                onActiveChange={onVoiceActive}
                onQuiet={onQuiet}
                onCheckin={onCheckin}
                onSendMessage={sendVoiceMessage}
              />
            </div>
            <p className="mt-1.5 text-center text-[11px] text-cyan-200/60">Jarvis can make mistakes. Check important info.</p>
          </form>
        </main>

        <aside className="hidden w-72 shrink-0 flex-col gap-3 overflow-hidden p-4 pl-0 xl:flex">
          <RightPanels schedules={schedules} log={log} />
        </aside>
      </div>

      {openReport && <ReportDialog report={openReport} onClose={() => setOpenReport(null)} />}
    </div>
  );
}
