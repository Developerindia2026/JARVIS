/** Names a hand-drawn line at once, without the AI model. Pure functions. */
import { distance, type Vec } from './gestures.ts';

export type LineName = 'line' | 'circle' | 'triangle' | 'rectangle' | 'curve' | 'closed shape';

const SAMPLES = 64;

/** Points at equal distances, so that slow and fast parts count the same. */
function resample(points: Vec[], length: number): Vec[] {
  const step = length / (SAMPLES - 1);
  const result = [points[0]];
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const part = distance(points[i - 1], points[i]);
    while (part > 0 && walked + part >= step * result.length && result.length < SAMPLES) {
      const t = (step * result.length - walked) / part;
      result.push({ x: points[i - 1].x + (points[i].x - points[i - 1].x) * t, y: points[i - 1].y + (points[i].y - points[i - 1].y) * t });
    }
    walked += part;
  }
  return result;
}

/** Ramer-Douglas-Peucker: only the corners remain. */
function simplify(points: Vec[], tolerance: number): Vec[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const base = distance(a, b);
  let far = 0;
  let most = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i];
    const away = base < 1e-6 ? distance(a, p) : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / base;
    if (away > most) [far, most] = [i, away];
  }
  if (most <= tolerance) return [a, b];
  return [...simplify(points.slice(0, far + 1), tolerance).slice(0, -1), ...simplify(points.slice(far), tolerance)];
}

function countCorners(points: Vec[], tolerance: number): number {
  // A closed line has no ends: cut it at the two points that are farthest apart
  const from = points.reduce((best, p, i) => (distance(p, points[0]) > distance(points[best], points[0]) ? i : best), 0);
  const turned = [...points.slice(from), ...points.slice(0, from)];
  const opposite = turned.reduce((best, p, i) => (distance(p, turned[0]) > distance(turned[best], turned[0]) ? i : best), 0);
  const corners = [
    ...simplify(turned.slice(0, opposite + 1), tolerance).slice(0, -1),
    ...simplify([...turned.slice(opposite), turned[0]], tolerance).slice(0, -1),
  ];
  return corners.filter((p, i) => {
    const before = corners[(i + corners.length - 1) % corners.length];
    const after = corners[(i + 1) % corners.length];
    const turn = Math.abs(Math.atan2(after.y - p.y, after.x - p.x) - Math.atan2(p.y - before.y, p.x - before.x));
    return Math.min(turn, 2 * Math.PI - turn) > Math.PI / 6;
  }).length;
}

export function recognise(line: Vec[]): LineName {
  let length = 0;
  for (let i = 1; i < line.length; i += 1) length += distance(line[i - 1], line[i]);
  if (line.length < 3 || length < 1e-6) return 'line';
  const ends = distance(line[0], line[line.length - 1]);
  if (length < ends * 1.12) return 'line';
  if (ends > length * 0.18) return 'curve';

  const points = resample(line, length);
  let area = 0;
  let around = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    area += (p.x * q.y - q.x * p.y) / 2;
    around += distance(p, q);
  });
  // 1 for a circle, 0.79 for a square, 0.6 for a triangle
  const roundness = (4 * Math.PI * Math.abs(area)) / around ** 2;
  if (roundness > 0.87) return 'circle';
  const corners = countCorners(points, around * 0.035);
  if (corners === 3 && roundness > 0.35) return 'triangle';
  if (corners === 4 && roundness > 0.4) return 'rectangle';
  return roundness > 0.8 ? 'circle' : 'closed shape';
}
