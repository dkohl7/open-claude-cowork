/* Run screen: giant digits, round/time stats, pause / skip / back. */
import {
  buildSegments, Session, diffCues, snapshot, displayFor, mmss, normalizeConfig, WARN_SECONDS,
} from './engine.js';
import {
  $, el, createFitter, openSheet, closeSheet, sheetOpen, cueFlash, goalFlash, reducedMotion,
} from './ui-kit.js';

const PHASE_LABEL = { ready: 'Get ready', work: 'Work', rest: 'Rest', done: 'Complete' };
const TICK_MS = 100;
const MAX_DOTS = 24;

const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';

export function createRun({ beeper, awake, onClose }) {
  const root = $('#live');
  const digits = $('#digits');
  const fit = createFitter($('#digitsWrap'), digits, { max: 900 });

  let session = null;
  let cfg = null;
  let segs = [];
  let timer = null;
  let prev = null;
  let shown = { text: '', stat: '', dots: '', next: '' };
  let awakeWarned = false;
  let hint = null; // short-lived message shown in the up-next line

  /* ---------- lifecycle ---------- */
  function open(config) {
    cfg = normalizeConfig(config);
    segs = buildSegments(cfg);
    session = new Session(segs);
    prev = null;
    shown = { text: '', stat: '', dots: '', next: '' };

    $('#dots').innerHTML = cfg.rounds <= MAX_DOTS ? '<i></i>'.repeat(cfg.rounds) : '';
    $('#dots').hidden = cfg.rounds > MAX_DOTS;
    root.classList.add('open');
    root.classList.remove('paused');
    document.body.classList.add('locked');

    awake.request().then(ok => {
      if (!ok && !awakeWarned) {
        awakeWarned = true;
        hint = { text: 'Screen may dim. Set Auto-Lock to Never.', until: Date.now() + 7000 };
      }
    });

    session.start();
    clearInterval(timer);
    timer = setInterval(tick, TICK_MS);
    tick(true);
  }

  function close() {
    clearInterval(timer);
    timer = null;
    awake.release();
    root.classList.remove('open');
    document.body.classList.remove('locked');
    onClose();
  }

  /* ---------- tick + render ---------- */
  function tick(force) {
    if (!session) return;
    if (!force && !session.running) return;
    const loc = session.update();
    const cues = diffCues(prev, loc);
    prev = snapshot(loc);
    for (const cue of cues) {
      beeper.play(cue);
      if (cue === 'finish') goalFlash();
      else if (cue !== 'tick' && cue !== 'start-ready') cueFlash();
    }
    render(loc, cues.length > 0);
    if (loc.done && timer) { clearInterval(timer); timer = null; awake.release(); }
  }

  function render(loc, changed) {
    const { seg } = loc;
    const phase = loc.done ? 'done' : seg.kind;
    const readyMs = segs[0].kind === 'ready' ? segs[0].ms : 0;
    const workoutTotal = session.total - readyMs;
    const workoutElapsed = Math.max(0, loc.elapsedMs - readyMs);

    root.dataset.phase = phase;
    $('#phaseLbl').textContent = PHASE_LABEL[phase];

    /* big digits: refit only when the character count changes */
    const text = displayFor(loc);
    if (text !== shown.text) {
      const relayout = text.length !== shown.text.length;
      digits.textContent = text;
      shown.text = text;
      if (relayout) fit();
      const crit = !loc.done && seg.kind !== 'ready' && loc.seconds <= WARN_SECONDS;
      digits.classList.toggle('crit', crit);
      if (!reducedMotion() && !loc.done) {
        digits.classList.remove('beat');
        void digits.offsetWidth;
        digits.classList.add('beat');
      }
    }

    /* progress bars */
    const segFrac = loc.done ? 1 : 1 - loc.remainMs / seg.ms;
    $('#progSeg').style.transform = `scaleX(${segFrac})`;
    $('#progAll').style.transform = `scaleX(${session.total ? loc.elapsedMs / session.total : 0})`;

    /* stats, title, next-up, dots: only touch the DOM when they change */
    const round = loc.done ? cfg.rounds : seg.kind === 'ready' ? 0 : seg.round;
    const elapsedSec = Math.floor(workoutElapsed / 1000);
    const leftSec = Math.ceil((workoutTotal - workoutElapsed) / 1000);
    const statKey = `${round}|${elapsedSec}|${leftSec}`;
    if (statKey !== shown.stat) {
      shown.stat = statKey;
      $('#statRound').textContent = `${round}/${cfg.rounds}`;
      $('#statElapsed').textContent = mmss(elapsedSec);
      $('#statLeft').textContent = mmss(leftSec);
    }

    const title =
      phase === 'ready' ? 'Starting' :
      phase === 'work' ? `Round ${seg.round} of ${cfg.rounds}` :
      phase === 'rest' ? `Rest after round ${seg.round}` : 'Workout complete';
    $('#liveTitle').textContent = title;

    let next = '';
    if (!loc.done) {
      const n = segs[loc.index + 1];
      next = !n ? 'Last round, finish strong' :
        n.kind === 'work' ? `Up next: round ${n.round}, ${mmss(n.ms / 1000)} work` :
        `Up next: ${mmss(n.ms / 1000)} rest`;
    } else {
      next = `${cfg.rounds} round${cfg.rounds === 1 ? '' : 's'} in ${mmss(workoutTotal / 1000)}`;
    }
    const hinted = hint && Date.now() < hint.until;
    if (hinted) next = hint.text;
    if (next !== shown.next) {
      shown.next = next;
      $('#nextUp').textContent = next;
      $('#nextUp').classList.toggle('warn', Boolean(hinted));
    }

    const doneCount = loc.done ? cfg.rounds : seg.kind === 'ready' ? 0 : seg.kind === 'work' ? seg.round - 1 : seg.round;
    const cur = !loc.done && seg.kind === 'work' ? seg.round - 1 : -1;
    const dotKey = `${doneCount}|${cur}`;
    if (dotKey !== shown.dots && cfg.rounds <= MAX_DOTS) {
      shown.dots = dotKey;
      [...$('#dots').children].forEach((d, i) => { d.className = i < doneCount ? 'done' : i === cur ? 'cur' : ''; });
    }

    $('#endBtn').hidden = loc.done;
    paintControls(loc.done);
    if (changed) fit();
  }

  function paintControls(done) {
    const paused = !session.running && !done;
    root.classList.toggle('paused', paused);
    $('#ctlRun').hidden = done;
    $('#ctlDone').hidden = !done;
    $('#pauseBtn').innerHTML = (paused ? ICON_PLAY : ICON_PAUSE) + `<span>${paused ? 'Resume' : 'Pause'}</span>`;
    $('#pauseBtn').setAttribute('aria-label', paused ? 'Resume' : 'Pause');
    $('#digitsWrap').setAttribute('aria-label', paused ? 'Resume timer' : 'Pause timer');
  }

  /* ---------- actions ---------- */
  function toggle() {
    if (!session || session.status === 'done') return;
    beeper.unlock();
    session.toggle();
    tick(true);
  }
  const skip = () => { if (session && session.status !== 'done') { session.skip(); tick(true); } };
  const back = () => { if (session && session.status !== 'done') { session.back(); tick(true); } };

  function confirmEnd() {
    if (!session || sheetOpen()) return;
    const wasRunning = session.running;
    if (wasRunning) { session.pause(); tick(true); }
    let ended = false;
    const node = el(
      '<div><h3>End workout?</h3><p class="sub">Your progress in this run is not saved.</p>' +
      '<button class="btn primary" id="keepGoing">Keep going</button>' +
      '<button class="btn danger" id="endNow">End workout</button></div>'
    );
    node.querySelector('#keepGoing').addEventListener('click', closeSheet);
    node.querySelector('#endNow').addEventListener('click', () => { ended = true; closeSheet(); });
    openSheet(node, {
      onClose() {
        if (ended) close();
        else if (wasRunning && session && session.status === 'paused') { session.resume(); tick(true); }
      },
    });
  }

  $('#pauseBtn').addEventListener('click', toggle);
  $('#digitsWrap').addEventListener('click', toggle);
  $('#skipBtn').addEventListener('click', skip);
  $('#backBtn').addEventListener('click', back);
  $('#endBtn').addEventListener('click', confirmEnd);
  $('#againBtn').addEventListener('click', () => { beeper.unlock(); open(cfg); });
  $('#closeBtn').addEventListener('click', close);

  document.addEventListener('keydown', e => {
    if (!root.classList.contains('open') || sheetOpen()) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') skip();
    else if (e.key === 'ArrowLeft') back();
    else if (e.key === 'Escape') confirmEnd();
  });

  /* catch up immediately when the page returns to the foreground */
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  return { open };
}
