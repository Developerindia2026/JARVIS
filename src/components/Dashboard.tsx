'use client';

// ============================================================
// 1. IMPORTS
// ============================================================

import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import { getJson, HttpError, postJson } from '@/lib/http';
import { CameraButton, CameraPreview } from './CameraView';
import InstallApp from './InstallApp';
import JarvisVoice, { type VoiceHandle } from './wakeJarvis';
import Scheduler from './Scheduler';
import ExtensionPrompt from './ExtensionPrompt';
import { ArrowUp, ExternalLink, FileText, LogOut, PencilRuler, Plus, UserRound } from 'lucide-react';
import type { WidgetPhase } from './JarvisWidget';
import Globe from './hud/Globe';
import Widgets from './hud/Widgets';
import type { Report } from '@/lib/report';
import FileUpload from './fileUpload';
import { getGreeting } from '@/lib/greeting';
import { isAgentEnabled, reportPage } from '@/lib/device/client';
import { checkIn } from '@/lib/checkin';
import { camera } from '@/lib/vision/camera';
import { askJarvis, type HistoryItem } from '@/lib/jarvisClient';
import { normalizeCommand } from '@/lib/jarvis/commands';
import { board } from '@/lib/drawer/board';
import { saveDrawing } from '@/lib/drawer/client';
import { parseDrawerCommand, type DrawerCommand } from '@/lib/drawer/commands';

// Hand tracking is large, so it is loaded only when the drawer opens
const CameraDrawer = dynamic(() => import('./CameraDrawer'), { ssr: false });
const ReportDialog = dynamic(() => import('./hud/ReportDialog'), { ssr: false });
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
    title: 'Rasta aur doori',
    prompt: 'India Gate Delhi se Taj Mahal Agra kitni door hai, rasta dikhao',
  },
  {
    title: 'Mere aas paas',
    prompt: 'Mere paas petrol pump dikhao',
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
          <strong key={index} className="font-semibold text-stone-50">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={index}
            className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[0.88em] text-orange-400"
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
            className="mb-3 min-w-0 overflow-hidden rounded-xl border border-white/10 bg-[#0a0b0c] last:mb-0"
          >
            {codeLanguage && (
              <div className="border-b border-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                {codeLanguage}
              </div>
            )}
            <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-6 text-stone-50 sm:p-4 sm:text-[13px]">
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
          className="mb-2 mt-4 text-base font-bold text-stone-50 first:mt-0 sm:text-lg"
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
      <div key={`code-${blocks.length}`} className="mb-3 overflow-hidden rounded-xl bg-[#0a0b0c]">
        <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-6 text-stone-50 sm:p-4 sm:text-[13px]">
          <code>{code.join('\n')}</code>
        </pre>
      </div>
    );
  }
  flushParagraph();
  flushList();
  return (
    <div className="min-w-0 text-sm leading-7 text-stone-200 [overflow-wrap:anywhere] sm:text-[15px]">
      {blocks}
    </div>
  );
}

const SHOW_EVERY_MS = 80;

/** One message. Kept as it is while another one is being written, however long the chat is. */
const MessageRow = memo(function MessageRow({ message, onOpenReport }: { message: Message; onOpenReport: (report: Report) => void }) {
  if (message.role === 'user') {
    return (
      <div className="jv-in flex justify-end">
        <p className="min-w-0 max-w-[88%] whitespace-pre-wrap rounded bg-brand px-4 py-2.5 text-sm leading-relaxed text-white [overflow-wrap:anywhere] sm:max-w-[78%] sm:text-base">
          {message.text}
        </p>
      </div>
    );
  }
  const { report, link } = message;
  return (
    <div className="jv-in min-w-0 rounded bg-[#1b1a1a]/90 px-4 py-3 sm:max-w-[88%] sm:px-5 sm:py-4">
      {message.text && <FormattedMessage text={message.text} />}
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex w-fit max-w-full items-center gap-2 rounded bg-white/10 px-3 py-2 text-sm transition hover:bg-white/15"
        >
          <ExternalLink size={16} className="shrink-0" />
          <span className="truncate">{new URL(link).hostname} kholo</span>
        </a>
      )}
      {report && (
        <button
          type="button"
          onClick={() => onOpenReport(report)}
          className="mt-3 flex max-w-full items-center gap-2 rounded bg-white/10 px-3 py-2 text-left text-sm transition hover:bg-white/15"
        >
          <FileText size={16} className="shrink-0" />
          <span className="truncate">{report.title}</span>
        </button>
      )}
    </div>
  );
});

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

    getJson<{ data?: string }>('/api/greet', controller.signal)
      .then(({ data }) => {
        setGreeting(getGreeting());
        setUserName(data ?? '');
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setGreeting(getGreeting());
        // Token missing, expired or user deleted: go back to login
        if (error instanceof HttpError && [401, 404].includes(error.status)) {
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

  // Voice state and the report popup
  const [phase, setPhase] = useState<WidgetPhase>('off');
  const [openReport, setOpenReport] = useState<Report | null>(null);

  // Camera drawer: drawing in the air with the hands
  const [drawerOpen, setDrawerOpen] = useState(false);
  const runDrawerCommand = useCallback(async (command: DrawerCommand): Promise<string> => {
    const nothing = 'Board abhi khaali hai, Sir.';
    switch (command.type) {
      case 'open':
        setDrawerOpen(true);
        return 'Camera drawer khol diya, Sir. Index finger se draw kijiye, ya dono haath paas laakar kholiye.';
      case 'close':
        setDrawerOpen(false);
        return 'Camera drawer band kar diya, Sir.';
      case 'undo':
        return board.undo() ? 'Pichla step hata diya.' : 'Undo karne ke liye kuch nahi hai, Sir.';
      case 'clear':
        return board.clear() ? 'Board saaf kar diya, Sir.' : nothing;
      case 'save':
        return (await saveDrawing()) ? 'Drawing download kar di, Sir.' : nothing;
      case 'bigger':
        return board.resizeLast(1.4) ? 'Bada kar diya.' : nothing;
      case 'smaller':
        return board.resizeLast(1 / 1.4) ? 'Chhota kar diya.' : nothing;
      case 'add':
        return board.add(command.solid) ? `${command.solid} bana diya, Sir.` : 'Board bhar gaya hai, Sir. Pehle kuch hataiye.';
    }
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
    // A smooth scroll for each piece of a reply would never come to rest
    bottomRef.current?.scrollIntoView({ behavior: isTyping ? 'auto' : 'smooth', block: 'end' });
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

      // Runs on this page, without the server
      const drawerCommand = attachment ? null : parseDrawerCommand(normalizeCommand(messageText), board.isOpen);
      if (drawerCommand) {
        const answer = await runDrawerCommand(drawerCommand);
        setInput('');
        setMessages((previous) => [
          ...previous,
          { id: crypto.randomUUID(), role: 'user', text: messageText },
          { id: crypto.randomUUID(), role: 'assistant', text: answer },
        ]);
        onVoiceText?.(answer);
        return answer;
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
      let showTimer: ReturnType<typeof setTimeout> | undefined;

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

          ({ documentId } = await postJson<{ documentId?: string }>('/api/rag/upload', formData, controller.signal));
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
            // Many pieces arrive per second; the screen needs only some of them
            showTimer ??= setTimeout(() => {
              showTimer = undefined;
              if (chatId === chatIdRef.current) showReply(reply);
            }, SHOW_EVERY_MS);
            onVoiceText?.(piece);
          },
        });

        if (chatId !== chatIdRef.current) return null;
        clearTimeout(showTimer);
        showReply(reply);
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

        const errorMessage = error instanceof Error ? error.message : 'Something went wrong.';

        // Keep the part that already arrived
        clearTimeout(showTimer);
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
    [runDrawerCommand]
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
  useEffect(() => reportPage(), []);

  // Jarvis speaks first when the user stays quiet. It becomes part of the chat, so an answer makes sense.
  const onQuiet = useCallback((count: number, signal: AbortSignal) =>
    // Someone who draws is quiet but busy; the drawer has comments of its own
    board.isOpen ? Promise.resolve(null) : checkIn(count, historyRef.current, signal), []);
  const onCheckin = useCallback((text: string) => {
    setMessages((previous) => [...previous, { id: crypto.randomUUID(), role: 'assistant', text }]);
    historyRef.current = [...historyRef.current, { role: 'assistant' as const, text }].slice(-12);
  }, []);

  // Reminders and scheduled tasks (see Scheduler)
  const voiceRef = useRef<VoiceHandle>(null);
  const announce = useCallback((text: string) => voiceRef.current?.announce(text) ?? false, []);

  const onDrawingComment = useCallback(
    (text: string) => {
      onCheckin(text);
      announce(text);
    },
    [announce, onCheckin]
  );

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
      await postJson('/api/auth/logout');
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
    <div className="hud relative flex h-dvh min-h-0 flex-col overflow-hidden text-stone-50 lg:flex-row">
      {/* MENU */}
      <aside className="side z-30 flex shrink-0 items-center justify-between gap-2 px-3 py-2 lg:my-3 lg:ml-3 lg:w-56 lg:flex-col lg:items-stretch lg:justify-start lg:gap-4 lg:p-4">
        <p className="text-base tracking-wide lg:text-lg">JARVIS</p>

        <button
          type="button"
          onClick={startNewChat}
          aria-label="New chat"
          title="New chat"
          className="ml-auto flex h-10 w-10 items-center justify-center gap-2 rounded bg-brand text-sm font-semibold text-white transition hover:bg-brand-hi lg:ml-0 lg:h-9 lg:w-full"
        >
          <Plus size={17} /> <span className="nav-label">New chat</span>
        </button>

        <nav aria-label="Jarvis" className="flex items-center gap-0.5 lg:flex-col lg:items-stretch lg:gap-1">
          <CameraButton />
          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            aria-pressed={drawerOpen}
            aria-label="Camera drawer"
            title="Camera drawer: haathon se hawa mein draw karo"
            className="nav-item"
          >
            <PencilRuler size={18} /> <span className="nav-label">Camera drawer</span>
          </button>
          <Scheduler onAnnounce={announce} onCommand={queueCommand} />
          <ExtensionPrompt onDesktopApp={setDesktopApp} />
          {/* A Windows program: of no use on a phone, where the space is needed */}
          {!desktopApp && <div className="hidden sm:block"><InstallApp className="nav-item" menuLabel="Windows app" /></div>}
        </nav>

        <details className="relative lg:mt-auto lg:border-t lg:border-white/10 lg:pt-3">
          <summary aria-label="Account" className="nav-item list-none [&::-webkit-details-marker]:hidden lg:h-11!">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-white/10 text-sm font-semibold">
              {userName.charAt(0).toUpperCase() || <UserRound size={16} />}
            </span>
            <span className="nav-label min-w-0 truncate">{userName}</span>
          </summary>
          <div className="hud-frame absolute right-0 z-50 mt-2 w-52 p-3 lg:bottom-full lg:left-0 lg:right-auto lg:mb-1 lg:mt-0 lg:w-full">
            <p className="truncate text-sm font-semibold">{userName}</p>
            <p className="text-xs text-stone-400">{PLAN}</p>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center gap-2 rounded bg-white/5 px-3 py-2 text-sm transition hover:bg-white/10 hover:text-red-300"
            >
              <LogOut size={15} /> Log out
            </button>
          </div>
        </details>
      </aside>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col xl:flex-row-reverse">
        {/* WIDGETS: a row on small screens, only before the chat begins; a column on large ones */}
        <aside
          aria-label="Widgets"
          className={`shrink-0 gap-2 overflow-y-auto p-3 pb-0 xl:w-60 xl:flex-col xl:p-3 ${
            drawerOpen ? 'hidden' : isEmpty ? 'grid grid-cols-2 sm:grid-cols-4 xl:flex' : 'hidden xl:flex'
          }`}
        >
          <Widgets />
        </aside>

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative h-0.5 shrink-0 overflow-hidden">{isTyping && <div className="hud-scan" />}</div>
          <p role="status" className="flex shrink-0 items-center gap-2 px-4 py-2 text-sm text-stone-300 sm:px-6 lg:py-3">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${isTyping || phase !== 'off' ? 'bg-orange-500' : 'bg-emerald-500'}`} />
            <span className="truncate">{isTyping ? status : PHASE_LABEL[phase]}</span>
          </p>
          {!drawerOpen && <CameraPreview />}

          <div className="relative flex min-h-0 flex-1 flex-col">
            <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-3 pb-4 sm:px-6">
                {isEmpty ? (
                  !drawerOpen && (
                    <div className="flex flex-1 flex-col items-center justify-center gap-4 sm:gap-6">
                      <Globe phase={isTyping ? 'processing' : phase} className="w-[min(28dvh,60vw)] sm:w-[min(46dvh,60vw)] [@media(max-height:520px)]:hidden" />

                      <div className="text-center">
                        <h1 className="break-words text-2xl sm:text-3xl">
                          {greeting}
                          {userName ? `, ${userName}` : ''}
                        </h1>
                        <p className="mt-2 text-sm text-stone-400">Mic dabaiye aur boliye, ya neeche likhiye.</p>
                      </div>

                      <div className="flex w-full flex-wrap justify-center gap-2">
                        {SUGGESTIONS.map((suggestion) => (
                          <button
                            key={suggestion.title}
                            type="button"
                            title={suggestion.prompt}
                            onClick={() => {
                              showWidget();
                              void sendMessage(suggestion.prompt);
                            }}
                            className="min-h-10 rounded bg-white/7 px-4 text-sm transition hover:bg-white/15"
                          >
                            {suggestion.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                ) : (
                  <div className="space-y-4">
                    {messages.map((message) => (
                      <MessageRow key={message.id} message={message} onOpenReport={setOpenReport} />
                    ))}
                    {isTyping && <p className="jv-in hud-callout">{status}</p>}
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {drawerOpen && (
              <CameraDrawer
                busy={isTyping || phase === 'speaking'}
                caption={isTyping ? status : lastReply}
                onClose={() => setDrawerOpen(false)}
                onComment={onDrawingComment}
              />
            )}
          </div>

          {/* INPUT */}
          <form
            onSubmit={handleSubmit}
            className="relative mx-auto w-full max-w-3xl shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4"
          >
            <div className="flex w-full min-w-0 items-end gap-1 rounded border border-white/10 bg-[#1b1a1a] p-2 transition focus-within:border-white/30 sm:gap-1.5">
              <FileUpload file={selectedFile} onFileChange={setSelectedFile} />
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask Jarvis anything..."
                aria-label="Message Jarvis"
                className="field-sizing-content max-h-40 min-h-6 min-w-0 flex-1 resize-none bg-transparent py-2 text-base outline-none placeholder:truncate placeholder:text-stone-400"
              />
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-white/15 text-white transition hover:bg-white/25 disabled:cursor-not-allowed disabled:bg-white/5 disabled:text-stone-500"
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
            <p className="mt-1.5 text-center text-[11px] text-stone-400">Jarvis can make mistakes. Check important info.</p>
          </form>
        </main>
      </div>

      {openReport && <ReportDialog report={openReport} onClose={() => setOpenReport(null)} />}
    </div>
  );
}
