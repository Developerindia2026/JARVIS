/**
 * The hologram board: what was drawn, and how hands change it. No camera, canvas or React here.
 *
 * - One hand, only the index finger straight: pencil
 * - Pinch on an object: pick it up, move it, let go. On the trash: delete it
 * - Pinch with both hands: size and rotation
 * - Both hands together (or both fists), then open and apart: a cube between the hands, as big as their
 *   distance. Hold still, or close the hands, to keep it
 */
import { distance, middle, type Hand, type Vec } from './gestures.ts';
import { recognise, type LineName } from './recognise.ts';

export type Solid = 'cube' | 'sphere' | 'pyramid';
type Common = {
  id: number;
  position: Vec;
  scale: number;
  /** Radians in the plane of the picture */
  angle: number;
};
export type Drawn = Common & ({ kind: Solid } | { kind: 'line'; points: Vec[]; name: LineName });

export type Mode = 'idle' | 'draw' | 'move' | 'resize' | 'build';
/** For the user interface; replaced only when something in it changes. */
export type BoardStatus = {
  mode: Mode;
  count: number;
  canUndo: boolean;
  solid: Solid;
  /** What is being drawn right now looks like this */
  guess: LineName | null;
  /** Grows with every finished change */
  revision: number;
};

type Grab = { hand: number; object: number; offset: Vec };
type Stretch = { object: number; hands: [number, number]; gap: number; turn: number; scale: number; angle: number; offset: Vec };
type Building = { id: number; hands: [number, number]; still: { gap: number; center: Vec; since: number } };

const POINT_MS = 120;
const LOST_MS = 220;
const MIN_LINE = 0.04;
const MIN_STEP = 0.004;
const REACH = 0.06;
const MAX_POINTS = 1_500;
const MAX_OBJECTS = 80;
const HISTORY = 50;
/** Hands stay "just together" this long: touching hands are often seen as one. */
const ARMED_MS = 1_500;
const FISTS_MS = 200;
const STILL_MS = 900;
const PAUSE_AFTER_BUILD_MS = 1_200;
const [MIN_SCALE, MAX_SCALE] = [0.05, 1.2];
const LINE_SCALE = [0.2, 6] as const;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const turnOf = (a: Vec, b: Vec) => Math.atan2(b.y - a.y, b.x - a.x);

/** From the picture to the own coordinates of a line, and back */
export function toLocal(object: Drawn, point: Vec): Vec {
  const [x, y] = [(point.x - object.position.x) / object.scale, (point.y - object.position.y) / object.scale];
  const [cos, sin] = [Math.cos(-object.angle), Math.sin(-object.angle)];
  return { x: x * cos - y * sin, y: x * sin + y * cos };
}
export function toPicture(object: Drawn, point: Vec): Vec {
  const [cos, sin] = [Math.cos(object.angle) * object.scale, Math.sin(object.angle) * object.scale];
  return { x: object.position.x + point.x * cos - point.y * sin, y: object.position.y + point.x * sin + point.y * cos };
}

export class Board {
  objects: readonly Drawn[] = [];
  /** The line that is being drawn */
  line: Vec[] = [];
  /** Part of the picture the user can see; new objects and the trash are placed in it */
  view = { left: 0, right: 16 / 9, top: 0, bottom: 1 };
  /** 0 to 1: how soon a cube that is being built stays as it is */
  settling = 0;
  isOpen = false;

  private nextId = 1;
  private history: (readonly Drawn[])[] = [];
  private pencil: { hand: number; since: number; seen: number; drawing: boolean } | null = null;
  private grabs: Grab[] = [];
  private stretch: Stretch | null = null;
  private building: Building | null = null;
  private armedUntil = 0;
  private fistsSince = 0;
  private pausedUntil = 0;
  private poses = new Map<number, Hand['pose']>();
  private seen = new Map<number, number>();
  private listeners = new Set<() => void>();
  private current: BoardStatus = { mode: 'idle', count: 0, canUndo: false, solid: 'cube', guess: null, revision: 0 };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  status = () => this.current;

  private publish(change: Partial<BoardStatus> = {}): void {
    const mode: Mode = this.building ? 'build' : this.stretch ? 'resize' : this.grabs.length ? 'move' : this.pencil?.drawing ? 'draw' : 'idle';
    const next = { ...this.current, mode, count: this.objects.length, canUndo: this.history.length > 0, ...change };
    if ((Object.keys(next) as (keyof BoardStatus)[]).every((key) => next[key] === this.current[key])) return;
    this.current = next;
    this.listeners.forEach((listener) => listener());
  }

  /* ───────────── Changes, also used by buttons and voice ───────────── */

  private remember(): void {
    this.history = [...this.history, this.objects].slice(-HISTORY);
  }
  private finished(): void {
    this.publish({ revision: this.current.revision + 1, guess: null });
  }
  private replace(id: number, change: Partial<Common>): void {
    this.objects = this.objects.map((object) => (object.id === id ? ({ ...object, ...change } as Drawn) : object));
  }
  /** Lets go of everything; needed before the objects change under the hands. */
  release(): void {
    this.grabs = [];
    this.stretch = null;
    this.building = null;
    this.pencil = null;
    this.line = [];
    this.settling = 0;
    this.publish({ guess: null });
  }

  add(kind: Solid): boolean {
    if (this.objects.length >= MAX_OBJECTS) return false;
    this.release();
    this.remember();
    const { left, right, top, bottom } = this.view;
    // Side by side, not on top of each other
    const shift = [0, -1, 1][this.objects.length % 3] * 0.22 * (right - left);
    this.objects = [...this.objects, { id: this.nextId++, kind, position: { x: (left + right) / 2 + shift, y: (top + bottom) / 2 }, scale: 0.25, angle: 0 }];
    this.finished();
    return true;
  }
  choose(solid: Solid): void {
    this.publish({ solid });
  }
  undo(): boolean {
    const before = this.history.at(-1);
    if (!before) return false;
    this.release();
    this.history = this.history.slice(0, -1);
    this.objects = before;
    this.finished();
    return true;
  }
  clear(): boolean {
    if (!this.objects.length) return false;
    this.release();
    this.remember();
    this.objects = [];
    this.finished();
    return true;
  }
  /** The object that was made last */
  resizeLast(factor: number): boolean {
    const last = this.objects.at(-1);
    if (!last) return false;
    this.release();
    this.remember();
    this.replace(last.id, { scale: this.limit(last, last.scale * factor) });
    this.finished();
    return true;
  }

  trash(): Vec & { radius: number } {
    const { left, right, bottom } = this.view;
    return { x: (left + right) / 2, y: bottom - 0.09, radius: 0.08 };
  }

  private limit(object: Drawn, scale: number): number {
    return object.kind === 'line' ? clamp(scale, ...LINE_SCALE) : clamp(scale, MIN_SCALE, MAX_SCALE);
  }

  /** The object at this point; the nearest one when several are there. */
  hit(point: Vec): Drawn | null {
    let best: { object: Drawn; away: number } | null = null;
    for (const object of this.objects) {
      let away: number;
      if (object.kind === 'line') {
        const local = toLocal(object, point);
        away = Math.min(...object.points.map((p) => distance(p, local))) * object.scale;
        const closed = object.name !== 'line' && object.name !== 'curve';
        const inside = closed && distance({ x: 0, y: 0 }, local) < Math.max(...object.points.map((p) => Math.hypot(p.x, p.y))) * 0.7;
        if (away > REACH && !inside) continue;
      } else {
        away = distance(object.position, point);
        if (away > Math.max(object.scale * 0.75, REACH)) continue;
      }
      if (!best || away <= best.away) best = { object, away };
    }
    return best?.object ?? null;
  }

  /** What the AI model should know in addition to the picture. */
  describe(): string {
    const { left, right, top, bottom } = this.view;
    const third = (value: number, names: [string, string, string]) => names[clamp(Math.floor(value * 3), 0, 2)];
    return this.objects
      .slice(-12)
      .map((object) => {
        const where = `${third((object.position.y - top) / (bottom - top), ['top', 'middle', 'bottom'])} ${third((object.position.x - left) / (right - left), ['left', 'center', 'right'])}`;
        if (object.kind !== 'line') return `${object.kind}, ${Math.round(object.scale * 100)}% of the picture height, ${where}`;
        return `hand-drawn ${object.name}, ${where}`;
      })
      .join('; ');
  }

  /* ───────────── Hands ───────────── */

  /** Called for every camera picture. `now` in milliseconds. */
  update(hands: Hand[], now: number): void {
    hands.forEach((hand) => this.seen.set(hand.id, now));
    // Not seen in one picture does not mean gone
    const gone = (id: number) => now - (this.seen.get(id) ?? 0) > LOST_MS;

    this.build(hands, now, gone);
    if (!this.building) {
      this.grab(hands, gone);
      this.draw(hands, now);
    }
    this.poses = new Map(hands.map((hand) => [hand.id, hand.pose]));
    for (const id of this.seen.keys()) if (gone(id)) this.seen.delete(id);
    this.publish();
  }

  private build(hands: Hand[], now: number, gone: (id: number) => boolean): void {
    const [a, b] = hands;
    const both = a !== undefined && b !== undefined;

    if (this.building) {
      const { id, hands: ids, still } = this.building;
      const missing = ids.some((hand) => !hands.some((seen) => seen.id === hand));
      const closed = hands.some((hand) => hand.pose === 'fist' || hand.pose === 'pinch' || hand.pose === 'point');
      if (missing || !both || closed) {
        if (closed || ids.some(gone)) this.finishBuilding(now);
        return;
      }
      const { gap, center, scale } = this.between(a, b);
      if (Math.abs(gap - still.gap) > 0.04 || distance(center, still.center) > 0.04) {
        this.building.still = { gap, center, since: now };
      }
      this.settling = clamp((now - this.building.still.since) / STILL_MS, 0, 1);
      this.replace(id, { position: center, scale });
      if (this.settling === 1) this.finishBuilding(now);
      return;
    }

    if (!both || this.grabs.length || this.stretch || this.pencil?.drawing || now < this.pausedUntil) {
      this.fistsSince = 0;
      return;
    }
    const size = (a.size + b.size) / 2;
    const gap = distance(a.palm, b.palm);
    const fists = a.pose === 'fist' && b.pose === 'fist';
    this.fistsSince = fists ? this.fistsSince || now : 0;
    const together = gap < size * 1.7 && a.pose !== 'pinch' && b.pose !== 'pinch';
    if (together || (fists && now - this.fistsSince >= FISTS_MS)) this.armedUntil = now + ARMED_MS;

    if (now < this.armedUntil && a.pose === 'open' && b.pose === 'open' && gap > size * 1.9 && this.objects.length < MAX_OBJECTS) {
      const { center, scale } = this.between(a, b);
      this.remember();
      const id = this.nextId++;
      this.objects = [...this.objects, { id, kind: this.current.solid, position: center, scale, angle: 0 }];
      this.building = { id, hands: [a.id, b.id], still: { gap, center, since: now } };
      this.pencil = null;
      this.line = [];
    }
  }

  /** The solid fits between the palms. */
  private between(a: Hand, b: Hand) {
    const gap = distance(a.palm, b.palm);
    return { gap, center: middle(a.palm, b.palm), scale: clamp((gap - (a.size + b.size) / 2) * 0.58, MIN_SCALE, MAX_SCALE) };
  }

  private finishBuilding(now: number): void {
    this.building = null;
    this.settling = 0;
    this.armedUntil = 0;
    this.fistsSince = 0;
    this.pausedUntil = now + PAUSE_AFTER_BUILD_MS;
    this.finished();
  }

  private grab(hands: Hand[], gone: (id: number) => boolean): void {
    const find = (id: number) => hands.find((hand) => hand.id === id);
    const letGo = (id: number) => {
      const hand = find(id);
      return hand ? hand.pose !== 'pinch' : gone(id);
    };

    if (this.stretch) {
      const { hands: ids, object } = this.stretch;
      const kept = ids.filter((id) => !letGo(id));
      if (kept.length < 2) {
        this.stretch = null;
        const hand = kept.length ? find(kept[0]) : undefined;
        const held = this.objects.find(({ id }) => id === object);
        // The other hand keeps holding it
        if (hand && held) this.grabs = [{ hand: hand.id, object, offset: { x: held.position.x - hand.pinch.x, y: held.position.y - hand.pinch.y } }];
        else this.finished();
      }
    }

    for (const grab of this.grabs) {
      if (!letGo(grab.hand)) continue;
      this.grabs = this.grabs.filter((other) => other !== grab);
      const held = this.objects.find(({ id }) => id === grab.object);
      const trash = this.trash();
      const at = held && { x: held.position.x - grab.offset.x, y: held.position.y - grab.offset.y };
      if (at && distance(at, trash) < trash.radius) this.objects = this.objects.filter(({ id }) => id !== grab.object);
      this.finished();
    }

    for (const hand of hands) {
      if (hand.pose !== 'pinch' || this.poses.get(hand.id) === 'pinch' || this.pencil?.drawing) continue;
      if (this.stretch || this.grabs.some((grab) => grab.hand === hand.id)) continue;
      const target = this.hit(hand.pinch);
      const first = this.grabs[0];
      if (first && (!target || target.id === first.object)) {
        // The second hand joins, wherever it pinches
        const other = find(first.hand);
        const object = this.objects.find(({ id }) => id === first.object);
        if (!other || !object) continue;
        const center = middle(other.pinch, hand.pinch);
        this.stretch = {
          object: object.id,
          hands: [other.id, hand.id],
          gap: Math.max(distance(other.pinch, hand.pinch), 0.03),
          turn: turnOf(other.pinch, hand.pinch),
          scale: object.scale,
          angle: object.angle,
          offset: { x: object.position.x - center.x, y: object.position.y - center.y },
        };
        this.grabs = [];
      } else if (target) {
        this.remember();
        this.grabs = [...this.grabs, { hand: hand.id, object: target.id, offset: { x: target.position.x - hand.pinch.x, y: target.position.y - hand.pinch.y } }];
      }
    }

    for (const { hand: id, object, offset } of this.grabs) {
      const hand = find(id);
      if (hand) this.replace(object, { position: { x: hand.pinch.x + offset.x, y: hand.pinch.y + offset.y } });
    }
    if (this.stretch) {
      const { hands: ids, object: id, gap, turn, scale, angle, offset } = this.stretch;
      const [a, b] = ids.map(find);
      const object = this.objects.find((other) => other.id === id);
      if (a && b && object) {
        const center = middle(a.pinch, b.pinch);
        this.replace(id, {
          position: { x: center.x + offset.x, y: center.y + offset.y },
          scale: this.limit(object, (scale * distance(a.pinch, b.pinch)) / gap),
          angle: angle + turnOf(a.pinch, b.pinch) - turn,
        });
      }
    }
  }

  private draw(hands: Hand[], now: number): void {
    if (this.grabs.length || this.stretch) return this.endLine();
    const hand = this.pencil ? hands.find(({ id }) => id === this.pencil!.hand) : hands.find(({ pose }) => pose === 'point');
    if (!this.pencil) {
      if (hand) this.pencil = { hand: hand.id, since: now, seen: now, drawing: false };
      return;
    }
    if (hand?.pose !== 'point') {
      // One unclear picture must not cut the line
      const clear = hand && hand.pose !== 'other';
      if (clear || now - this.pencil.seen > LOST_MS) this.endLine();
      return;
    }
    this.pencil.seen = now;
    if (!this.pencil.drawing) {
      if (now - this.pencil.since < POINT_MS || this.objects.length >= MAX_OBJECTS) return;
      this.pencil.drawing = true;
    }
    const last = this.line.at(-1);
    if (last && distance(last, hand.tip) < MIN_STEP) return;
    if (this.line.length >= MAX_POINTS) return this.endLine();
    this.line = [...this.line, hand.tip];
    if (this.line.length % 8 === 0) this.publish({ guess: recognise(this.line) });
  }

  private endLine(): void {
    const points = this.line;
    this.pencil = null;
    this.line = [];
    if (!points.length) return;
    const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    // Too short: the finger only pointed at something
    if (Math.hypot(right - left, bottom - top) < MIN_LINE) return this.publish({ guess: null });
    const position = { x: (left + right) / 2, y: (top + bottom) / 2 };
    this.remember();
    this.objects = [
      ...this.objects,
      { id: this.nextId++, kind: 'line', name: recognise(points), points: points.map((p) => ({ x: p.x - position.x, y: p.y - position.y })), position, scale: 1, angle: 0 },
    ];
    this.finished();
  }
}

/** The one board of this page: it keeps the drawing when the drawer is closed. */
export const board = new Board();
