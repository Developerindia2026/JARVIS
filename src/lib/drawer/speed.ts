/** Chooses how finely and how often the drawer paints, so that it stays smooth on a slow computer. */
const LEVELS = [
  { density: 1, everyMs: 0 },
  { density: 1, everyMs: 33 },
  { density: 0.5, everyMs: 66 },
];
const MEASURED = 45;
/** The screen shows 60 pictures per second; more time than this between them means it cannot keep up. */
const SLOW_MS = 24;
/** After a change, and while the hand model loads, the times say little */
const SETTLE_MS = 1_500;

export class PaintSpeed {
  private step: number;
  private last = 0;
  private ignoreUntil = 0;
  private times: number[] = [];

  constructor(cores = navigator.hardwareConcurrency || 4) {
    this.step = cores <= 4 ? 1 : 0;
  }

  /** Without a graphics card the processor paints everything, and the hands need it too. */
  slowest(): void {
    this.step = LEVELS.length - 1;
  }

  /** Call it for every picture of the screen. */
  level(now: number): (typeof LEVELS)[number] {
    if (!this.ignoreUntil) this.ignoreUntil = now + SETTLE_MS;
    const passed = now - this.last;
    this.last = now;
    // Long gaps come from a hidden tab
    if (now > this.ignoreUntil && passed < 500 && this.step < LEVELS.length - 1) this.times.push(passed);
    if (this.times.length >= MEASURED) {
      const middle = this.times.sort((a, b) => a - b)[Math.floor(MEASURED / 2)];
      this.times = [];
      if (middle > SLOW_MS) {
        this.step += 1;
        this.ignoreUntil = now + SETTLE_MS;
      }
    }
    return LEVELS[this.step];
  }
}
