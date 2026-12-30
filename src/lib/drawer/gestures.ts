/**
 * Reads what a hand does from its 21 points (MediaPipe order: 0 wrist, 4 thumb tip, 8 index tip, ...).
 * Pure functions. Unit of length: the height of the camera picture. x grows to the right of the
 * mirrored picture, as the user sees it.
 */
export type Vec = { x: number; y: number };
export type Pose = 'pinch' | 'point' | 'open' | 'fist' | 'other';
export type Hand = {
  id: number;
  pose: Pose;
  /** Tip of the index finger: the pencil */
  tip: Vec;
  /** Between thumb and index finger: what a pinch holds */
  pinch: Vec;
  palm: Vec;
  /** Wrist to middle knuckle; tells how near the hand is */
  size: number;
};

export const distance = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const middle = (a: Vec, b: Vec): Vec => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** A pinch starts tight and ends clearly open, so that it does not flicker. */
const PINCH_START = 0.3;
const PINCH_END = 0.5;

export function readHand(points: Vec[], aspect: number, wasPinching: boolean): Omit<Hand, 'id'> {
  const at = (index: number): Vec => ({ x: (1 - points[index].x) * aspect, y: points[index].y });
  const wrist = at(0);
  const palm = middle(wrist, at(9));
  const size = Math.max(distance(wrist, at(9)), distance(at(5), at(17)), 0.001);
  const isStraight = (tip: number, joint: number, knuckle: number) =>
    distance(wrist, at(tip)) > distance(wrist, at(joint)) + size * 0.1 && distance(at(tip), at(knuckle)) > size * 0.5;

  const index = isStraight(8, 6, 5);
  const others = [isStraight(12, 10, 9), isStraight(16, 14, 13), isStraight(20, 18, 17)].filter(Boolean).length;
  const gap = distance(at(4), at(8)) / size;
  // In a fist the thumb also touches the index finger, but its tip is then at the palm
  const reaches = distance(at(8), at(5)) > size * 0.45;

  let pose: Pose = 'other';
  if (reaches && gap < (wasPinching ? PINCH_END : PINCH_START)) pose = 'pinch';
  else if (index && others === 0) pose = 'point';
  else if (index && others >= 2) pose = 'open';
  else if (!index && others === 0) pose = 'fist';
  return { pose, tip: at(8), pinch: middle(at(4), at(8)), palm, size };
}

const MAX_JUMP = 0.3;

/** Follows hands from picture to picture: gives them stable ids and removes the trembling. */
export class HandFollower {
  private last: Hand[] = [];
  private nextId = 1;

  update(hands: Vec[][], aspect: number): Hand[] {
    const free = [...this.last];
    this.last = hands.map((points) => {
      const raw = readHand(points, aspect, false);
      free.sort((a, b) => distance(a.palm, raw.palm) - distance(b.palm, raw.palm));
      const before = free[0] && distance(free[0].palm, raw.palm) < MAX_JUMP ? free.shift() : undefined;
      if (!before) return { id: this.nextId++, ...raw };
      const now = readHand(points, aspect, before.pose === 'pinch');
      return {
        ...now,
        id: before.id,
        tip: steady(before.tip, now.tip),
        pinch: steady(before.pinch, now.pinch),
        palm: steady(before.palm, now.palm),
      };
    });
    return this.last;
  }
}

/** Slow movement is smoothed, fast movement follows at once. */
function steady(before: Vec, now: Vec): Vec {
  const share = Math.min(1, 0.35 + distance(before, now) * 14);
  return { x: before.x + (now.x - before.x) * share, y: before.y + (now.y - before.y) * share };
}
