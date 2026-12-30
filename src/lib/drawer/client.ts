/** Browser side: what Jarvis sees of the drawing, and saving it. */
import { toBase64 } from '@/lib/vision/camera';
import { board } from './board.ts';
import { picture } from './render.ts';

const LOOK_WIDTH = 900;
const SAVE_WIDTH = 1920;

export type Drawing = { image: string; description: string };

/** Null while the drawer is closed or nothing is drawn. */
export async function currentDrawing(): Promise<Drawing | null> {
  if (!board.isOpen || (!board.objects.length && !board.line.length)) return null;
  const blob = await picture(board, LOOK_WIDTH).convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  return { image: await toBase64(blob), description: board.describe() };
}

export async function saveDrawing(): Promise<boolean> {
  if (!board.objects.length) return false;
  const url = URL.createObjectURL(await picture(board, SAVE_WIDTH).convertToBlob({ type: 'image/png' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `jarvis-drawing-${new Date().toISOString().slice(0, 10)}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** One spoken sentence of Jarvis about the drawing, or null when there is nothing new to say. */
export async function commentOn(drawing: Drawing, said: string[], signal: AbortSignal): Promise<string | null> {
  const response = await fetch('/api/drawer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...drawing, said }),
    signal,
  });
  if (!response.ok) throw new Error(`Comment: status ${response.status}`);
  return (await response.json()).text;
}
