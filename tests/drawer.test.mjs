// Run with: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import { Board } from '../src/lib/drawer/board.ts';
import { parseDrawerCommand } from '../src/lib/drawer/commands.ts';
import { HandFollower, readHand } from '../src/lib/drawer/gestures.ts';
import { recognise } from '../src/lib/drawer/recognise.ts';
import { getTimeOfDay, pickGreeting, WAKE_GREETINGS } from '../src/lib/greeting.ts';
import { normalizeCommand } from '../src/lib/jarvis/commands.ts';

const hand = (id, pose, x, y = 0.5) => ({ id, pose, tip: { x, y }, pinch: { x, y }, palm: { x, y }, size: 0.15 });
/** Plays pictures at 30 per second. */
function player(board) {
  let now = 1_000;
  return (count, make) => {
    for (let i = 0; i < count; i += 1) board.update(make(count === 1 ? 1 : i / (count - 1)), (now += 33));
  };
}
const path = (corners, steps = 20) =>
  corners.slice(1).flatMap((to, i) => Array.from({ length: steps }, (_, s) => ({ x: corners[i].x + ((to.x - corners[i].x) * s) / steps, y: corners[i].y + ((to.y - corners[i].y) * s) / steps })));
const p = (x, y) => ({ x, y });
const wobble = (points) => points.map(({ x, y }, i) => p(x + Math.sin(i * 1.7) * 0.004, y + Math.cos(i * 2.3) * 0.004));

test('names of drawn lines', () => {
  const circle = Array.from({ length: 60 }, (_, i) => p(0.5 + 0.2 * Math.cos(i / 9.7), 0.5 + 0.2 * Math.sin(i / 9.7)));
  assert.equal(recognise(wobble(circle)), 'circle');
  assert.equal(recognise(wobble(path([p(0.2, 0.2), p(0.8, 0.2), p(0.8, 0.6), p(0.2, 0.6), p(0.2, 0.2)]))), 'rectangle');
  // Started in the middle of a side
  assert.equal(recognise(wobble(path([p(0.5, 0.2), p(0.8, 0.2), p(0.8, 0.6), p(0.2, 0.6), p(0.2, 0.2), p(0.5, 0.2)]))), 'rectangle');
  assert.equal(recognise(wobble(path([p(0.5, 0.2), p(0.8, 0.7), p(0.2, 0.7), p(0.5, 0.2)]))), 'triangle');
  assert.equal(recognise(wobble(path([p(0.1, 0.1), p(0.9, 0.5)]))), 'line');
  assert.equal(recognise(circle.slice(0, 30)), 'curve');
  assert.equal(recognise([p(0, 0)]), 'line');
});

test('one finger draws; an unclear picture does not cut the line', () => {
  const board = new Board();
  const play = player(board);
  play(30, (t) => [hand(1, t > 0.5 && t < 0.56 ? 'other' : 'point', 0.3 + t * 0.6)]);
  assert.equal(board.status().mode, 'draw');
  play(2, () => [hand(1, 'open', 0.9)]);
  assert.equal(board.objects.length, 1);
  assert.equal(board.objects[0].name, 'line');
  assert.equal(board.status().mode, 'idle');
  // Only pointing, without moving
  play(20, () => [hand(1, 'point', 0.4)]);
  play(2, () => [hand(1, 'open', 0.4)]);
  assert.equal(board.objects.length, 1);
});

test('hands together, then apart: a cube as big as the distance', () => {
  for (const start of ['together', 'fists']) {
    const board = new Board();
    const play = player(board);
    if (start === 'together') play(5, () => [hand(1, 'open', 0.8), hand(2, 'open', 0.95)]);
    else play(10, () => [hand(1, 'fist', 0.6), hand(2, 'fist', 1.1)]);
    // Touching hands are seen as one for a moment
    play(4, () => [hand(1, 'other', 0.87)]);
    play(20, (t) => [hand(1, 'open', 0.7 - t * 0.2), hand(2, 'open', 1.05 + t * 0.2)]);
    assert.equal(board.status().mode, 'build', start);
    const small = board.objects[0].scale;
    play(20, (t) => [hand(1, 'open', 0.5 - t * 0.2), hand(2, 'open', 1.25 + t * 0.2)]);
    assert.ok(board.objects[0].scale > small * 1.4);
    assert.equal(board.objects[0].kind, 'cube');
    assert.ok(Math.abs(board.objects[0].position.x - 0.875) < 0.01);
    play(32, () => [hand(1, 'open', 0.3), hand(2, 'open', 1.45)]);
    assert.equal(board.status().mode, 'idle', 'stays when the hands are still');
    const kept = board.objects[0].scale;
    play(60, (t) => [hand(1, 'open', 0.3 + t * 0.2), hand(2, 'open', 1.45 - t * 0.2)]);
    assert.equal(board.objects.length, 1);
    assert.equal(board.objects[0].scale, kept);
  }
});

test('two open hands alone make nothing', () => {
  const board = new Board();
  player(board)(60, (t) => [hand(1, 'open', 0.5 - t * 0.2), hand(2, 'open', 1.2 + t * 0.2)]);
  assert.equal(board.objects.length, 0);
});

test('pinch moves, two hands resize and turn, trash deletes, undo restores', () => {
  const board = new Board();
  const play = player(board);
  board.add('cube');
  const { x, y } = board.objects[0].position;
  play(2, () => [hand(1, 'open', x, y)]);
  play(20, (t) => [hand(1, 'pinch', x + t * 0.4, y)]);
  assert.equal(board.status().mode, 'move');
  assert.ok(Math.abs(board.objects[0].position.x - (x + 0.4)) < 1e-9);

  const at = x + 0.4;
  play(1, () => [hand(1, 'pinch', at, y), hand(2, 'open', at + 0.2, y)]);
  play(20, (t) => [hand(1, 'pinch', at, y), hand(2, 'pinch', at + 0.2 + t * 0.2, y)]);
  assert.equal(board.status().mode, 'resize');
  assert.ok(Math.abs(board.objects[0].scale - 0.5) < 1e-9);
  play(2, () => [hand(1, 'pinch', at, y), hand(2, 'pinch', at, y + 0.4)]);
  assert.ok(Math.abs(board.objects[0].angle - Math.PI / 2) < 1e-9);
  // One hand lets go, the other still holds it
  play(2, () => [hand(1, 'pinch', at, y), hand(2, 'open', at, y + 0.4)]);
  assert.equal(board.status().mode, 'move');

  const trash = board.trash();
  play(10, () => [hand(1, 'pinch', trash.x, trash.y)]);
  play(1, () => [hand(1, 'open', trash.x, trash.y)]);
  assert.equal(board.objects.length, 0);
  assert.ok(board.undo());
  assert.equal(board.objects[0].scale, 0.25);
  assert.ok(board.undo());
  assert.equal(board.undo(), false);
});

test('a pinch on empty space does nothing', () => {
  const board = new Board();
  board.add('sphere');
  const before = board.objects;
  player(board)(20, (t) => [hand(1, 'pinch', 0.05 + t * 0.1, 0.05)]);
  assert.deepEqual(board.objects, before);
});

/** 21 points of an upright hand; `bent` fingers have their tip at the palm. */
function landmarks({ bent = [], pinch = false, x = 0.5 } = {}) {
  const points = Array.from({ length: 21 }, () => p(x, 0.8));
  [[5, -0.05], [9, -0.015], [13, 0.02], [17, 0.05]].forEach(([base, dx], finger) => {
    const curled = bent.includes(finger);
    [0, 0.08, 0.13, 0.17].forEach((up, joint) => (points[base + joint] = p(x + dx, 0.6 - (curled && joint > 1 ? 0.03 : up))));
  });
  points[4] = pinch ? p(points[8].x, points[8].y + 0.01) : p(x - 0.15, 0.62);
  return points;
}

test('poses of a hand', () => {
  const pose = (options, was = false) => readHand(landmarks(options), 1, was).pose;
  assert.equal(pose(), 'open');
  assert.equal(pose({ bent: [1, 2, 3] }), 'point');
  assert.equal(pose({ bent: [0, 1, 2, 3] }), 'fist');
  assert.equal(pose({ pinch: true }), 'pinch');
  assert.equal(pose({ pinch: true, bent: [1, 2, 3] }), 'pinch');
});

test('hands keep their id when their order changes', () => {
  const follower = new HandFollower();
  const [a, b] = follower.update([landmarks({ x: 0.2 }), landmarks({ x: 0.8 })], 1);
  const [c, d] = follower.update([landmarks({ x: 0.79 }), landmarks({ x: 0.21 })], 1);
  assert.deepEqual([c.id, d.id], [b.id, a.id]);
  // Mirrored: what is left in the camera is right for the user
  assert.ok(a.palm.x > b.palm.x);
});

test('commands', () => {
  const read = (text, open = true) => {
    const command = parseDrawerCommand(normalizeCommand(text), open);
    return command && [command.type, command.solid].filter(Boolean).join(':');
  };
  for (const text of ['jarvis jara camera drawer openn krna', 'Hey Jarvis, camera drawer kholo', 'जार्विस ज़रा कैमरा ड्रॉअर ओपन करना', 'open the drawing board', 'hologram mode on karo', 'कैमरा ड्राइंग खोलो']) {
    assert.equal(read(text, false), 'open', text);
  }
  const cases = {
    'drawer band karo': 'close', 'close the camera drawer': 'close', 'undo karo': 'undo', 'last wala hatao': 'undo', 'sab mita do': 'clear', 'board saaf karo': 'clear',
    'सब मिटा दो': 'clear', 'ek cube banao': 'add:cube', 'gola bana do': 'add:sphere', 'क्यूब बनाओ': 'add:cube', 'isko bada karo': 'bigger', 'chhota kar do': 'smaller', 'drawing save karo': 'save',
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(read(text), expected, text);
  for (const text of ['cube kaise banta hai', 'camera kholo', 'maine kya banaya', 'drawer mat kholo', 'sab files delete karo', 'report banao', 'youtube band karo']) assert.equal(read(text), null, text);
  assert.equal(read('sab mita do', false), null);
});

test('greetings fit the time and never repeat the last ones', async () => {
  const { createRequire } = await import('node:module');
  const app = createRequire(import.meta.url)('../desktop-agent/src/greeting.cjs');
  let recent = [];
  for (let i = 0; i < 200; i += 1) {
    const text = pickGreeting(new Date(2026, 0, 1, 9), recent);
    assert.ok(WAKE_GREETINGS.morning.includes(text));
    assert.ok(!recent.includes(text));
    recent = [...recent, text].slice(-3);
  }
  for (let hour = 0; hour < 24; hour += 1) {
    const date = new Date(2026, 0, 1, hour);
    const part = getTimeOfDay(hour);
    assert.equal(app.partOfDay(hour), part);
    assert.match(app.pickGreeting('desktop-agent/voice', date, []), new RegExp(`^${part}-\\d\\.wav$`));
  }
  // One sentence each
  for (const text of Object.values(WAKE_GREETINGS).flat()) assert.doesNotMatch(text, /[.!?।]\s/);
});
