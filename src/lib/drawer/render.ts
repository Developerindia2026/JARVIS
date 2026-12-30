/** Paints the board as a blue hologram on a 2D canvas. */
import { toPicture, type Board, type Drawn, type Solid } from './board.ts';
import type { Hand, Vec } from './gestures.ts';

type Vec3 = [number, number, number];
/** Edges as lines through points of a body with side or diameter 1 */
type Wire = Vec3[][];
type Paint = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** From the coordinates of the board to pixels */
export type Frame = { scale: number; left: number; top: number };

const GLOW: [width: number, color: string][] = [
  [16, 'rgba(37, 99, 235, 0.16)'],
  [8, 'rgba(59, 130, 246, 0.4)'],
  [2.6, 'rgba(191, 219, 254, 0.95)'],
];
const FACE = 'rgba(59, 130, 246, 0.1)';
const TILT = -0.42;
const CAMERA = 3.2;

const ring = (at: (turn: number) => Vec3): Vec3[] => Array.from({ length: 33 }, (_, i) => at((i / 32) * 2 * Math.PI));
const h = 0.5;
const square = (y: number): Vec3[] => [[-h, y, -h], [h, y, -h], [h, y, h], [-h, y, h], [-h, y, -h]];
const WIRES: Record<Solid, Wire> = {
  cube: [square(-h), square(h), ...square(-h).slice(0, 4).map(([x, y, z]): Vec3[] => [[x, y, z], [x, h, z]])],
  pyramid: [square(h), ...square(h).slice(0, 4).map((corner): Vec3[] => [corner, [0, -h, 0]])],
  sphere: [
    ...[-0.3, 0, 0.3].map((y) => ring((t) => [Math.sqrt(0.25 - y * y) * Math.cos(t), y, Math.sqrt(0.25 - y * y) * Math.sin(t)])),
    ...[0, 1, 2].map((i) => ring((t) => [h * Math.cos(t) * Math.cos((i * Math.PI) / 3), h * Math.sin(t), h * Math.cos(t) * Math.sin((i * Math.PI) / 3)])),
  ],
};
const SIDES: Record<Solid, Vec3[][]> = {
  cube: [square(-h), square(h), ...[0, 1, 2, 3].map((i): Vec3[] => {
    const [[ax, , az], [bx, , bz]] = [square(0)[i], square(0)[i + 1]];
    return [[ax, -h, az], [bx, -h, bz], [bx, h, bz], [ax, h, az]];
  })],
  pyramid: [square(h), ...[0, 1, 2, 3].map((i): Vec3[] => [square(h)[i], square(h)[i + 1], [0, -h, 0]])],
  sphere: [],
};

/** Turned around the upright axis, seen slightly from above, with perspective. */
function project([x, y, z]: Vec3, spin: number): Vec {
  const [cos, sin] = [Math.cos(spin), Math.sin(spin)];
  const [x1, z1] = [x * cos - z * sin, x * sin + z * cos];
  const [y2, z2] = [y * Math.cos(TILT) - z1 * Math.sin(TILT), y * Math.sin(TILT) + z1 * Math.cos(TILT)];
  const near = CAMERA / (CAMERA + z2);
  return { x: x1 * near, y: y2 * near };
}

const toPixel = ({ scale, left, top }: Frame, { x, y }: Vec): Vec => ({ x: x * scale + left, y: y * scale + top });

function trace(paint: Paint, points: Vec[], smooth: boolean): void {
  if (!points.length) return;
  paint.moveTo(points[0].x, points[0].y);
  if (!smooth) return points.slice(1).forEach(({ x, y }) => paint.lineTo(x, y));
  for (let i = 1; i < points.length - 1; i += 1) {
    paint.quadraticCurveTo(points[i].x, points[i].y, (points[i].x + points[i + 1].x) / 2, (points[i].y + points[i + 1].y) / 2);
  }
  paint.lineTo(points[points.length - 1].x, points[points.length - 1].y);
}

function glow(paint: Paint, lines: Vec[][], smooth: boolean, strength: number): void {
  paint.beginPath();
  lines.forEach((points) => trace(paint, points, smooth));
  for (const [width, color] of GLOW) {
    paint.lineWidth = width * strength;
    paint.strokeStyle = color;
    paint.stroke();
  }
}

function drawObject(paint: Paint, object: Drawn, frame: Frame, spin: number, strength: number): void {
  const place = (point: Vec) => toPixel(frame, toPicture(object, point));
  if (object.kind === 'line') return glow(paint, [object.points.map(place)], true, strength);
  paint.fillStyle = FACE;
  for (const side of SIDES[object.kind]) {
    paint.beginPath();
    trace(paint, side.map((corner) => place(project(corner, spin))), false);
    paint.fill();
  }
  glow(paint, WIRES[object.kind].map((edge) => edge.map((point) => place(project(point, spin)))), false, strength);
}

export function paintBoard(paint: Paint, board: Board, frame: Frame, spin: number, strength = 1): void {
  paint.save();
  paint.lineCap = 'round';
  paint.lineJoin = 'round';
  paint.globalCompositeOperation = 'lighter';
  for (const object of board.objects) drawObject(paint, object, frame, spin, strength);
  if (board.line.length) glow(paint, [board.line.map((point) => toPixel(frame, point))], true, strength);
  paint.restore();
}

/** What each hand does right now, and the trash while something is held. */
export function paintHands(paint: Paint, board: Board, hands: Hand[], frame: Frame): void {
  const { mode } = board.status();
  paint.save();
  paint.lineWidth = 2;
  if (mode === 'move') {
    const trash = board.trash();
    const { x, y } = toPixel(frame, trash);
    paint.beginPath();
    paint.arc(x, y, trash.radius * frame.scale, 0, 2 * Math.PI);
    paint.fillStyle = 'rgba(30, 64, 175, 0.45)';
    paint.fill();
    paint.strokeStyle = 'rgba(147, 197, 253, 0.9)';
    paint.setLineDash([6, 5]);
    paint.stroke();
    paint.setLineDash([]);
    paint.fillStyle = '#dbeafe';
    paint.font = '600 13px system-ui, sans-serif';
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    paint.fillText('Hatao', x, y);
  }
  for (const { pose, tip, pinch, palm } of hands) {
    const [at, radius] = pose === 'point' ? [tip, 7] : pose === 'pinch' ? [pinch, 13] : [palm, 20];
    const { x, y } = toPixel(frame, at);
    paint.beginPath();
    paint.arc(x, y, radius, 0, 2 * Math.PI);
    paint.strokeStyle = pose === 'point' || pose === 'pinch' ? 'rgba(219, 234, 254, 0.95)' : 'rgba(96, 165, 250, 0.45)';
    paint.stroke();
    if (pose === 'pinch') {
      paint.fillStyle = 'rgba(96, 165, 250, 0.5)';
      paint.fill();
    }
  }
  if (mode === 'build' && board.settling > 0 && board.objects.length) {
    // Full circle: the new object stays as it is
    const { x, y } = toPixel(frame, board.objects[board.objects.length - 1].position);
    paint.beginPath();
    paint.arc(x, y, 26, -Math.PI / 2, -Math.PI / 2 + board.settling * 2 * Math.PI);
    paint.lineWidth = 4;
    paint.strokeStyle = '#dbeafe';
    paint.stroke();
  }
  paint.restore();
}

/** Only the drawing on a dark background, without the user: for Jarvis and for saving. */
export function picture(board: Board, width: number): OffscreenCanvas {
  const { left, right, top, bottom } = board.view;
  const scale = width / (right - left);
  const canvas = new OffscreenCanvas(Math.round(width), Math.round((bottom - top) * scale));
  const paint = canvas.getContext('2d')!;
  paint.fillStyle = '#020617';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paintBoard(paint, board, { scale, left: -left * scale, top: -top * scale }, 0.6, Math.max(1, width / 900));
  return canvas;
}
