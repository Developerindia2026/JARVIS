'use client';

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { Box, Circle, CircleHelp, Download, MessageCircle, MessageCircleOff, Pyramid, Trash2, Undo2, X } from 'lucide-react';
import { board, type Mode, type Solid } from '@/lib/drawer/board';
import { commentOn, currentDrawing, saveDrawing } from '@/lib/drawer/client';
import { HandFollower, type Hand } from '@/lib/drawer/gestures';
import type { LineName } from '@/lib/drawer/recognise';
import { paintBoard, paintHands } from '@/lib/drawer/render';
import { PaintSpeed } from '@/lib/drawer/speed';
import { loadTracker, releaseTracker, type HandTracker } from '@/lib/drawer/tracker';
import { camera } from '@/lib/vision/camera';

/** After the last change; the user may still be in the middle of something. */
const PAUSE_MS = 1_800;
/** At most one comment in this time: the free AI plan has a limit. */
const COMMENT_GAP_MS = 9_000;

const SOLIDS: { kind: Solid; label: string; Icon: typeof Box }[] = [
  { kind: 'cube', label: 'Cube', Icon: Box },
  { kind: 'sphere', label: 'Sphere', Icon: Circle },
  { kind: 'pyramid', label: 'Pyramid', Icon: Pyramid },
];
const MODE_LABEL: Record<Mode, string> = {
  idle: 'Taiyaar',
  draw: 'Draw ho raha hai',
  move: 'Pakda hua hai: chhodne ke liye ungliyan kholo',
  resize: 'Size aur angle badal raha hai',
  build: 'Ban raha hai: rukne ke liye haath sthir rakho',
};
const GUESS_LABEL: Record<LineName, string> = {
  line: 'line',
  circle: 'circle',
  triangle: 'triangle',
  rectangle: 'rectangle',
  curve: 'curve',
  'closed shape': 'shape',
};
const HELP = [
  ['Pencil', 'Sirf index finger seedhi rakho aur hawa mein draw karo. Rokne ke liye haath khol do.'],
  ['3D object', 'Dono haath paas lao (ya mutthi banao), phir khol kar door karo. Jitna door, utna bada. Ek second sthir rakho to ban jayega.'],
  ['Uthana aur rakhna', 'Object par thumb aur index finger se pinch karo, le jao aur chhod do. "Hatao" par chhodne se delete hoga.'],
  ['Size aur rotation', 'Object ko dono haath se pinch karo, phir door, paas ya ghumao.'],
];

type DrawerProps = {
  /** Jarvis is answering or speaking, so it should not comment */
  busy: boolean;
  /** What Jarvis does or said last; the chat is hidden behind the drawer */
  caption: string;
  onClose: () => void;
  onComment: (text: string) => void;
};

export default function CameraDrawer({ busy, caption, onClose, onComment }: DrawerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const status = useSyncExternalStore(board.subscribe, board.status, board.status);
  const cameraState = useSyncExternalStore(camera.subscribe, camera.state, () => 'off' as const);
  const [tracking, setTracking] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [comments, setComments] = useState(true);
  const [help, setHelp] = useState(true);

  useEffect(() => {
    board.isOpen = true;
    void camera.hold();
    return () => {
      board.isOpen = false;
      board.release();
      camera.release();
    };
  }, []);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = cameraState === 'on' ? camera.stream() : null;
  }, [cameraState]);

  // Camera picture → hands → board → canvas
  useEffect(() => {
    let stopped = false;
    let request = 0;
    let tracker: HandTracker | null = null;
    const speed = new PaintSpeed();
    loadTracker().then(
      (loaded) => {
        if (stopped) return;
        tracker = loaded;
        if (!loaded.graphics) {
          speed.slowest();
          camera.slowDown();
        }
        setTracking('ready');
      },
      (error) => {
        console.error('[drawer] Hand tracking is not available:', error);
        if (!stopped) setTracking('failed');
      }
    );

    const follower = new HandFollower();
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let hands: Hand[] = [];
    let asking = false;
    let seenTime = -1;
    let failures = 0;
    let changed = true;
    let painted = 0;

    const look = async (video: HTMLVideoElement, aspect: number) => {
      if (!tracker || asking || !video.videoWidth || video.readyState < 2 || video.currentTime === seenTime) return;
      asking = true;
      seenTime = video.currentTime;
      try {
        const points = await tracker.find(video);
        if (stopped) return;
        hands = follower.update(points, aspect);
        failures = 0;
      } catch (error) {
        if (stopped) return;
        hands = [];
        failures += 1;
        if (failures === 10) {
          console.error('[drawer] Hand tracking stopped:', error);
          tracker = null;
          setTracking('failed');
        }
      } finally {
        asking = false;
      }
      board.update(hands, performance.now());
      changed = true;
    };

    const step = (now: number) => {
      request = requestAnimationFrame(step);
      const [video, canvas] = [videoRef.current, canvasRef.current];
      const paint = canvas?.getContext('2d');
      if (!video || !canvas || !paint) return;

      const [width, height] = [canvas.clientWidth, canvas.clientHeight];
      if (!width || !height) return;
      // Same crop as object-fit: cover of the video
      const aspect = video.videoWidth ? video.videoWidth / video.videoHeight : 16 / 9;
      const scale = Math.max(width / aspect, height);
      const frame = { scale, left: (width - aspect * scale) / 2, top: (height - scale) / 2 };
      board.view = { left: -frame.left / scale, right: (width - frame.left) / scale, top: -frame.top / scale, bottom: (height - frame.top) / scale };
      void look(video, aspect);

      const { density, everyMs } = speed.level(now);
      if (canvas.width !== Math.round(width * density) || canvas.height !== Math.round(height * density)) {
        canvas.width = Math.round(width * density);
        canvas.height = Math.round(height * density);
        changed = true;
      }
      // Solids turn; everything else is painted only after a change
      const turning = !calm && board.objects.some(({ kind }) => kind !== 'line');
      if (now - painted < everyMs - 4 || !(changed || turning)) return;
      changed = false;
      painted = now;
      paint.setTransform(density, 0, 0, density, 0, 0);
      paint.clearRect(0, 0, width, height);
      paintBoard(paint, board, frame, calm ? 0.6 : now / 2_600);
      paintHands(paint, board, hands, frame);
    };
    const stopListening = board.subscribe(() => (changed = true));
    request = requestAnimationFrame(step);
    return () => {
      stopped = true;
      stopListening();
      cancelAnimationFrame(request);
      releaseTracker();
    };
  }, [attempt]);

  // Jarvis watches: a comment after each pause in the drawing
  const saidRef = useRef<string[]>([]);
  const lastCommentRef = useRef(0);
  const comment = useEffectEvent(async (signal: AbortSignal) => {
    const drawing = await currentDrawing();
    if (!drawing || signal.aborted) return;
    lastCommentRef.current = Date.now();
    const text = await commentOn(drawing, saidRef.current, signal).catch((error) => {
      if (!signal.aborted) console.warn('[drawer] No comment:', error);
      return null;
    });
    if (!text || signal.aborted) return;
    saidRef.current = [...saidRef.current, text].slice(-4);
    onComment(text);
  });
  const { revision, mode, count } = status;
  const commentedRef = useRef(revision);
  useEffect(() => {
    if (!comments || busy || mode !== 'idle' || !count || commentedRef.current === revision) return;
    const stopped = new AbortController();
    const wait = Math.max(PAUSE_MS, lastCommentRef.current + COMMENT_GAP_MS - Date.now());
    const timer = setTimeout(() => {
      void comment(stopped.signal).then(() => {
        // Interrupted by a question: comment later
        if (!stopped.signal.aborted) commentedRef.current = revision;
      });
    }, wait);
    return () => {
      clearTimeout(timer);
      stopped.abort();
    };
  }, [busy, comments, count, mode, revision]);

  const problem =
    cameraState === 'blocked'
      ? 'Camera ki permission nahi hai. Address bar ke icon se Camera ko Allow karo.'
      : cameraState === 'missing'
        ? 'Camera nahi mil raha. Dekho ki wo connected hai aur koi doosri app use nahi kar rahi.'
        : cameraState === 'off'
          ? 'Camera band hai.'
          : tracking === 'failed'
            ? 'Hand tracking shuru nahi ho paya. Internet check karke dobara try karo.'
            : '';
  const label =
    cameraState === 'starting' || tracking === 'loading'
      ? 'Hand tracking load ho raha hai'
      : status.guess && mode === 'draw'
        ? `Draw ho raha hai: ${GUESS_LABEL[status.guess]}`
        : MODE_LABEL[mode];

  return (
    <section aria-label="Camera drawer" className="absolute inset-0 z-30 flex flex-col overflow-hidden bg-[#0a0b0c] text-stone-50">
      <video ref={videoRef} autoPlay muted playsInline aria-hidden="true" className="absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-55" />
      <canvas ref={canvasRef} role="img" aria-label={count ? `Drawing: ${count} objects` : 'Khaali board'} className="absolute inset-0 h-full w-full" />

      <div className="relative flex items-start justify-between gap-2 p-3">
        <p role="status" className="bg-[#0a0b0c]/75 px-3 py-2 text-sm text-stone-200">{label}</p>
        <div className="flex flex-wrap justify-end gap-1.5">
          <DrawerButton label={comments ? 'Jarvis ke comments band karo' : 'Jarvis ke comments chalu karo'} pressed={comments} onClick={() => setComments(!comments)}>
            {comments ? <MessageCircle size={18} /> : <MessageCircleOff size={18} />}
          </DrawerButton>
          <DrawerButton label="Kaise use karein" pressed={help} onClick={() => setHelp(!help)}>
            <CircleHelp size={18} />
          </DrawerButton>
          <DrawerButton label="Camera drawer band karo" onClick={onClose}>
            <X size={18} />
          </DrawerButton>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-3">
        {problem ? (
          <div role="alert" className="max-w-sm bg-[#0a0b0c]/90 p-4 text-center text-sm">
            <p>{problem}</p>
            <button
              type="button"
              onClick={() => {
                if (tracking === 'failed') {
                  setTracking('loading');
                  setAttempt(attempt + 1);
                }
                void camera.hold();
              }}
              className="mt-3 border border-white/20 px-4 py-2 text-stone-200 hover:bg-white/10"
            >
              Dobara try karo
            </button>
          </div>
        ) : (
          help && (
            <div className="max-w-xl bg-[#0a0b0c]/85 p-4">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {HELP.map(([title, text]) => (
                  <div key={title}>
                    <dt className="font-semibold text-orange-400">{title}</dt>
                    <dd className="mt-0.5 text-stone-200">{text}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-stone-400">
                Aapka video isi computer par rehta hai. Hand tracking (Google MediaPipe) sirf usage aur speed ke aankde Google ko bhejta hai. Comments ke liye Jarvis sirf drawing ki picture dekhta hai.
              </p>
              <button type="button" onClick={() => setHelp(false)} className="mt-4 w-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hi">
                Shuru karo
              </button>
            </div>
          )
        )}
      </div>

      {caption && <p className="relative mx-auto mb-2 line-clamp-3 max-w-xl bg-[#0a0b0c]/80 px-3 py-2 text-center text-sm">{caption}</p>}

      <div className="relative flex flex-wrap items-center justify-center gap-1.5 p-3 pt-0">
        {SOLIDS.map(({ kind, label: name, Icon }) => (
          <button
            key={kind}
            type="button"
            aria-pressed={status.solid === kind}
            title={`Dono haath se ab ${name} banega. Double click: turant jodo`}
            onClick={() => board.choose(kind)}
            onDoubleClick={() => board.add(kind)}
            className={`flex h-10 items-center gap-2 border px-3 text-sm ${status.solid === kind ? 'border-brand bg-brand text-white' : 'border-white/10 bg-[#0a0b0c]/75 text-stone-200 hover:bg-white/10'}`}
          >
            <Icon size={16} /> {name}
          </button>
        ))}
        <DrawerButton label="Undo" disabled={!status.canUndo} onClick={() => board.undo()}>
          <Undo2 size={18} />
        </DrawerButton>
        <DrawerButton label="Sab mitao" disabled={!count} onClick={() => board.clear()}>
          <Trash2 size={18} />
        </DrawerButton>
        <DrawerButton label="Drawing save karo" disabled={!count} onClick={() => void saveDrawing()}>
          <Download size={18} />
        </DrawerButton>
      </div>
    </section>
  );
}

type ButtonProps = { label: string; pressed?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode };

function DrawerButton({ label, pressed, disabled, onClick, children }: ButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className="flex h-10 w-10 items-center justify-center border border-white/10 bg-[#0a0b0c]/75 text-stone-200 hover:bg-white/10 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
