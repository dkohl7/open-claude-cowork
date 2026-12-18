/*
 * Timer engine. Pure logic, no DOM, no audio, so it can be unit tested in Node.
 *
 * A workout is a flat list of segments: ready, then work, rest, work, rest ... work.
 * There is no rest after the last round. Time is tracked as elapsed milliseconds
 * from a wall clock, never by counting ticks, so a throttled or suspended page
 * (iPhone lock screen, backgrounded tab) always catches up to the right moment.
 */

export const READY_SECONDS = 3;
export const WARN_SECONDS = 3; // last N seconds of a segment tick

export const LIMITS = Object.freeze({
  work: { min: 1, max: 5999 },
  rest: { min: 0, max: 5999 },
  rounds: { min: 1, max: 99 },
});

export const DEFAULT_CONFIG = Object.freeze({ work: 40, rest: 20, rounds: 8 });

export function clamp(value, lo, hi, fallback = lo) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

export function normalizeConfig(c = {}) {
  return {
    work: clamp(c.work, LIMITS.work.min, LIMITS.work.max, DEFAULT_CONFIG.work),
    rest: clamp(c.rest, LIMITS.rest.min, LIMITS.rest.max, DEFAULT_CONFIG.rest),
    rounds: clamp(c.rounds, LIMITS.rounds.min, LIMITS.rounds.max, DEFAULT_CONFIG.rounds),
  };
}

/** Seconds -> "m:ss". */
export function mmss(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/** Work plus rest time in ms, not counting the get-ready countdown. */
export function workoutMs(config) {
  const { work, rest, rounds } = normalizeConfig(config);
  return (rounds * work + (rounds - 1) * rest) * 1000;
}

export function buildSegments(config, readySeconds = READY_SECONDS) {
  const { work, rest, rounds } = normalizeConfig(config);
  const segs = [];
  let t = 0;
  const push = (kind, round, seconds) => {
    const ms = seconds * 1000;
    segs.push({ kind, round, ms, start: t, end: t + ms });
    t += ms;
  };
  if (readySeconds > 0) push('ready', 0, readySeconds);
  for (let r = 1; r <= rounds; r++) {
    push('work', r, work);
    if (r < rounds && rest > 0) push('rest', r, rest);
  }
  return segs;
}

export function totalMs(segs) {
  return segs.length ? segs[segs.length - 1].end : 0;
}

/**
 * Where are we at `elapsedMs`? `seconds` is the whole number shown on the clock
 * (remaining time rounded up, so a 40 s segment shows 40 first and 1 last).
 */
export function locate(segs, elapsedMs) {
  const total = totalMs(segs);
  const e = Math.min(Math.max(0, elapsedMs), total);
  const last = segs.length - 1;
  if (e >= total) {
    return { done: true, index: last, seg: segs[last], intoMs: segs[last].ms, remainMs: 0, seconds: 0, elapsedMs: total };
  }
  let i = 0;
  while (i < last && e >= segs[i].end) i++;
  const seg = segs[i];
  const remainMs = seg.end - e;
  return { done: false, index: i, seg, intoMs: e - seg.start, remainMs, seconds: Math.ceil(remainMs / 1000), elapsedMs: e };
}

/** Text for the big digits. Short segments show plain seconds, long ones m:ss. */
export function displayFor(loc) {
  if (loc.done) return 'DONE';
  return loc.seg.ms >= 60000 ? mmss(loc.seconds) : String(loc.seconds);
}

/**
 * Sound/flash cues to fire when moving from snapshot `prev` to `loc`.
 * Only the newest transition is reported, so catching up after a suspend
 * plays one cue, not a burst.
 *   start-<kind>  a segment began    tick  one of the last 3 seconds    finish
 */
export function diffCues(prev, loc) {
  if (!loc) return [];
  if (loc.done) return prev && prev.done ? [] : ['finish'];
  if (!prev || prev.done || prev.index !== loc.index) return ['start-' + loc.seg.kind];
  if (loc.seconds < prev.seconds && loc.seconds >= 1 && loc.seconds <= WARN_SECONDS) return ['tick'];
  return [];
}

export function snapshot(loc) {
  return { index: loc.index, seconds: loc.seconds, done: loc.done };
}

/**
 * A running workout. All state is "elapsed ms so far" plus the wall-clock time
 * the current run began, so pause/resume is exact and the clock is injectable
 * for tests.
 */
export class Session {
  constructor(segs, clock = () => Date.now()) {
    this.segs = segs;
    this.clock = clock;
    this.total = totalMs(segs);
    this.base = 0; // ms accumulated before the current run
    this.runStart = null; // clock() value when the current run began
    this.status = 'idle'; // idle | running | paused | done
  }

  get running() {
    return this.runStart !== null;
  }

  elapsed() {
    const live = this.runStart === null ? 0 : this.clock() - this.runStart;
    return Math.min(this.total, this.base + live);
  }

  locate() {
    return locate(this.segs, this.elapsed());
  }

  start() {
    this.base = 0;
    this.runStart = this.clock();
    this.status = 'running';
  }

  pause() {
    if (this.status !== 'running') return;
    this.base = this.elapsed();
    this.runStart = null;
    this.status = 'paused';
  }

  resume() {
    if (this.status !== 'paused') return;
    this.runStart = this.clock();
    this.status = 'running';
  }

  toggle() {
    if (this.status === 'running') this.pause();
    else if (this.status === 'paused') this.resume();
  }

  seek(ms) {
    this.base = Math.min(this.total, Math.max(0, ms));
    if (this.running) this.runStart = this.clock();
  }

  /** Jump to the start of the next segment (or finish). */
  skip() {
    const loc = this.locate();
    if (!loc.done) this.seek(loc.seg.end);
  }

  /** Restart the current segment, or go to the previous one if just started. */
  back() {
    const loc = this.locate();
    if (loc.done) return;
    if (loc.intoMs > 2000 || loc.index === 0) this.seek(loc.seg.start);
    else this.seek(this.segs[loc.index - 1].start);
  }

  /** Read the position and latch the done state. Call this every tick. */
  update() {
    const loc = this.locate();
    if (loc.done && this.status !== 'done') {
      this.base = this.total;
      this.runStart = null;
      this.status = 'done';
    }
    return loc;
  }
}
