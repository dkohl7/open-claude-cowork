import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSegments, totalMs, locate, displayFor, diffCues, snapshot,
  Session, normalizeConfig, workoutMs, mmss, clamp,
} from '../js/engine.js';

const cfg = { work: 40, rest: 20, rounds: 3 };

test('clamp and normalizeConfig fall back and limit', () => {
  assert.equal(clamp('abc', 1, 10, 7), 7);
  assert.equal(clamp(500, 1, 10), 10);
  assert.deepEqual(normalizeConfig({ work: 0, rest: -5, rounds: 500 }), { work: 1, rest: 0, rounds: 99 });
  assert.deepEqual(normalizeConfig({}), { work: 40, rest: 20, rounds: 8 });
});

test('mmss formats', () => {
  assert.equal(mmss(0), '0:00');
  assert.equal(mmss(65), '1:05');
  assert.equal(mmss(5999), '99:59');
});

test('segments: ready, work, rest ... work with no trailing rest', () => {
  const segs = buildSegments(cfg);
  assert.deepEqual(segs.map(s => s.kind), ['ready', 'work', 'rest', 'work', 'rest', 'work']);
  assert.deepEqual(segs.map(s => s.round), [0, 1, 1, 2, 2, 3]);
  assert.equal(totalMs(segs), (3 + 3 * 40 + 2 * 20) * 1000);
  assert.equal(workoutMs(cfg), (3 * 40 + 2 * 20) * 1000);
});

test('zero rest drops rest segments', () => {
  const segs = buildSegments({ work: 30, rest: 0, rounds: 2 });
  assert.deepEqual(segs.map(s => s.kind), ['ready', 'work', 'work']);
});

test('single round has no rest', () => {
  const segs = buildSegments({ work: 30, rest: 10, rounds: 1 });
  assert.deepEqual(segs.map(s => s.kind), ['ready', 'work']);
});

test('locate shows remaining time rounded up', () => {
  const segs = buildSegments(cfg);
  assert.equal(locate(segs, 0).seconds, 3);
  assert.equal(locate(segs, 1).seconds, 3);
  assert.equal(locate(segs, 999).seconds, 3);
  assert.equal(locate(segs, 1000).seconds, 2);
  const w = locate(segs, 3000); // first instant of work
  assert.equal(w.seg.kind, 'work');
  assert.equal(w.seconds, 40);
  assert.equal(locate(segs, 3000 + 39999).seconds, 1);
  assert.equal(locate(segs, 3000 + 40000).seg.kind, 'rest');
});

test('locate reports done at and past the end', () => {
  const segs = buildSegments(cfg);
  assert.equal(locate(segs, totalMs(segs)).done, true);
  assert.equal(locate(segs, totalMs(segs) + 99999).done, true);
  assert.equal(locate(segs, -50).index, 0);
});

test('displayFor uses seconds under a minute and m:ss from a minute up', () => {
  const short = buildSegments({ work: 45, rest: 0, rounds: 1 });
  assert.equal(displayFor(locate(short, 3000)), '45');
  const long = buildSegments({ work: 90, rest: 0, rounds: 1 });
  assert.equal(displayFor(locate(long, 3000)), '1:30');
  assert.equal(displayFor(locate(long, 1e9)), 'DONE');
});

test('cues: start, last-3 ticks, finish, and no burst after a long jump', () => {
  const segs = buildSegments({ work: 5, rest: 5, rounds: 2 });
  let prev = null;
  const run = ms => {
    const loc = locate(segs, ms);
    const c = diffCues(prev, loc);
    prev = snapshot(loc);
    return c;
  };
  assert.deepEqual(run(0), ['start-ready']);
  assert.deepEqual(run(500), []);
  assert.deepEqual(run(1000), ['tick']); // 2
  assert.deepEqual(run(2000), ['tick']); // 1
  assert.deepEqual(run(3000), ['start-work']); // 5
  assert.deepEqual(run(4000), []); // 4
  assert.deepEqual(run(5000), ['tick']); // 3
  assert.deepEqual(run(6000), ['tick']); // 2
  assert.deepEqual(run(7000), ['tick']); // 1
  assert.deepEqual(run(8000), ['start-rest']);
  assert.deepEqual(run(18000 + 5000), ['finish']);
  assert.deepEqual(run(99999), []);

  // suspended for a long time: one cue for where we landed, not many
  prev = snapshot(locate(segs, 3000));
  assert.deepEqual(diffCues(prev, locate(segs, 14000)), ['start-work']);
});

test('session: pause and resume keep exact elapsed time', () => {
  let now = 1000;
  const s = new Session(buildSegments(cfg), () => now);
  s.start();
  now += 5000;
  assert.equal(s.elapsed(), 5000);
  s.pause();
  now += 60000; // paused for a minute
  assert.equal(s.elapsed(), 5000);
  assert.equal(s.status, 'paused');
  s.resume();
  now += 2000;
  assert.equal(s.elapsed(), 7000);
  assert.equal(s.status, 'running');
});

test('session: skip and back', () => {
  let now = 0;
  const s = new Session(buildSegments(cfg), () => now);
  s.start();
  s.skip(); // out of ready
  assert.equal(s.locate().seg.kind, 'work');
  now += 10000;
  s.back(); // more than 2 s in: restart this segment
  assert.equal(s.locate().intoMs, 0);
  assert.equal(s.locate().seg.kind, 'work');
  now += 1000;
  s.back(); // under 2 s in: go to previous
  assert.equal(s.locate().seg.kind, 'ready');
  s.back(); // at the very start: stays put
  assert.equal(s.elapsed(), 0);
});

test('session: skip while paused moves the position and stays paused', () => {
  let now = 0;
  const s = new Session(buildSegments(cfg), () => now);
  s.start();
  s.pause();
  s.skip();
  assert.equal(s.status, 'paused');
  assert.equal(s.locate().seg.kind, 'work');
  now += 5000;
  assert.equal(s.locate().intoMs, 0);
});

test('session: finishes and latches done', () => {
  let now = 0;
  const s = new Session(buildSegments({ work: 2, rest: 0, rounds: 1 }), () => now);
  s.start();
  now += 4999;
  assert.equal(s.update().done, false);
  now += 1;
  assert.equal(s.update().done, true);
  assert.equal(s.status, 'done');
  assert.equal(s.running, false);
  s.toggle(); // no effect once done
  assert.equal(s.status, 'done');
});
