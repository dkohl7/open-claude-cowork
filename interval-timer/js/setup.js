/* Setup screen: total-time hero, presets, three steppers, Start. */
import { LIMITS, normalizeConfig, workoutMs, mmss, clamp } from './engine.js';
import { BUILTIN_PRESETS, MAX_PRESETS } from './store.js';
import { $, el, esc, holdRepeat, openSheet, closeSheet, toast } from './ui-kit.js';
import { startMist, stopMist } from './mist.js';

const FIELD_LABEL = { work: 'Active time', rest: 'Rest time', rounds: 'Rounds' };
const SNAP = { sec: 5, min: 60 }; // step size per unit toggle, in seconds

/** Compact preset summary: "20/10 x8", long values as m:ss. */
const short = s => (s >= 60 ? mmss(s) : String(s));

export function createSetup({ state, persist, beeper, onStart }) {
  const root = $('#setup');

  /* ---------- state changes ---------- */
  function setField(field, value) {
    const lim = LIMITS[field];
    state[field] = clamp(value, lim.min, lim.max, state[field]);
    persist();
    render();
  }

  /** Step to the next multiple of the unit, so 0:40 on Min goes to 1:00, not 1:40. */
  function step(field, dir) {
    if (field === 'rounds') return setField('rounds', state.rounds + dir);
    const u = SNAP[state.unit[field]];
    const v = state[field];
    setField(field, dir > 0 ? (Math.floor(v / u) + 1) * u : (Math.ceil(v / u) - 1) * u);
  }

  /* ---------- render ---------- */
  const matches = (p, c) => p.work === c.work && p.rest === c.rest && p.rounds === c.rounds;

  function chip(p, saved, c) {
    const on = matches(p, c) ? ' on' : '';
    return (
      `<div class="chip${on}${saved ? ' saved' : ''}">` +
      `<button class="chip-main" data-preset="${esc(p.id)}"><b>${esc(p.name)}</b>` +
      `<small>${short(p.work)}/${short(p.rest)} x${p.rounds}</small></button>` +
      (saved ? `<button class="chip-x" data-del="${esc(p.id)}" aria-label="Delete ${esc(p.name)}">&times;</button>` : '') +
      '</div>'
    );
  }

  function render() {
    const c = normalizeConfig(state);
    $('#workVal').textContent = mmss(c.work);
    $('#restVal').textContent = mmss(c.rest);
    $('#roundsVal').textContent = c.rounds;
    $('#totalNum').textContent = mmss(workoutMs(c) / 1000);
    $('#totalSub').textContent =
      `${c.rounds} round${c.rounds === 1 ? '' : 's'} \u00b7 ${mmss(c.work)} work \u00b7 ` +
      (c.rest ? `${mmss(c.rest)} rest` : 'no rest');

    for (const f of ['work', 'rest']) {
      root.querySelectorAll(`[data-field="${f}"] .unit button`).forEach(b => {
        b.classList.toggle('on', b.dataset.unit === state.unit[f]);
        b.setAttribute('aria-pressed', String(b.dataset.unit === state.unit[f]));
      });
    }

    $('#presetRow').innerHTML =
      BUILTIN_PRESETS.map(p => chip(p, false, c)).join('') +
      state.presets.map(p => chip(p, true, c)).join('') +
      (state.presets.length < MAX_PRESETS ? '<button class="chip add" id="savePreset">+ Save</button>' : '');

    const snd = $('#soundBtn');
    snd.setAttribute('aria-pressed', String(state.sound));
    snd.setAttribute('aria-label', state.sound ? 'Sound on' : 'Sound off');
    snd.classList.toggle('off', !state.sound);
  }

  /* ---------- sheets ---------- */
  function editDuration(field) {
    const total = state[field];
    const node = el(
      `<div><h3>${FIELD_LABEL[field]}</h3><p class="sub">Type minutes and seconds.</p>` +
      '<div class="fld-row">' +
      `<div class="fld"><label for="edMin">Min</label><input id="edMin" type="number" inputmode="numeric" min="0" max="99" value="${Math.floor(total / 60)}"></div>` +
      `<div class="fld"><label for="edSec">Sec</label><input id="edSec" type="number" inputmode="numeric" min="0" max="59" value="${total % 60}"></div>` +
      '</div><button class="btn primary" id="edOk">Set</button><button class="btn ghost" id="edNo">Cancel</button></div>'
    );
    const commit = () => {
      const m = Number($('#edMin').value) || 0;
      const s = Number($('#edSec').value) || 0;
      setField(field, m * 60 + s);
      closeSheet();
    };
    node.querySelector('#edOk').addEventListener('click', commit);
    node.querySelector('#edNo').addEventListener('click', closeSheet);
    node.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
    openSheet(node);
    setTimeout(() => { const i = $('#edMin'); if (i) { i.focus(); i.select(); } }, 60);
  }

  function editRounds() {
    const node = el(
      '<div><h3>Rounds</h3><p class="sub">1 to 99.</p>' +
      `<div class="fld"><input id="edRounds" type="number" inputmode="numeric" min="1" max="99" value="${state.rounds}" aria-label="Rounds"></div>` +
      '<button class="btn primary" id="edOk">Set</button><button class="btn ghost" id="edNo">Cancel</button></div>'
    );
    const commit = () => { setField('rounds', Number($('#edRounds').value)); closeSheet(); };
    node.querySelector('#edOk').addEventListener('click', commit);
    node.querySelector('#edNo').addEventListener('click', closeSheet);
    node.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
    openSheet(node);
    setTimeout(() => { const i = $('#edRounds'); if (i) { i.focus(); i.select(); } }, 60);
  }

  function savePresetSheet() {
    const c = normalizeConfig(state);
    const node = el(
      `<div><h3>Save preset</h3><p class="sub">${esc(short(c.work))}/${esc(short(c.rest))} x${c.rounds}</p>` +
      '<div class="fld"><input id="pName" type="text" maxlength="24" placeholder="Name, like Friday shifts" aria-label="Preset name" autocomplete="off"></div>' +
      '<button class="btn primary" id="pOk">Save</button><button class="btn ghost" id="pNo">Cancel</button></div>'
    );
    const commit = () => {
      const name = $('#pName').value.trim();
      if (!name) { $('#pName').focus(); return; }
      state.presets.push({ id: 'p' + Date.now().toString(36), name: name.slice(0, 24), ...c });
      persist();
      render();
      closeSheet();
      toast('Saved ' + name);
    };
    node.querySelector('#pOk').addEventListener('click', commit);
    node.querySelector('#pNo').addEventListener('click', closeSheet);
    node.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
    openSheet(node);
    setTimeout(() => { const i = $('#pName'); if (i) i.focus(); }, 60);
  }

  /* ---------- wiring ---------- */
  root.querySelectorAll('[data-field]').forEach(card => {
    const f = card.dataset.field;
    holdRepeat(card.querySelector('[data-dir="-1"]'), () => step(f, -1));
    holdRepeat(card.querySelector('[data-dir="1"]'), () => step(f, 1));
    card.querySelector('.val').addEventListener('click', () => (f === 'rounds' ? editRounds() : editDuration(f)));
    card.querySelectorAll('.unit button').forEach(b =>
      b.addEventListener('click', () => { state.unit[f] = b.dataset.unit; persist(); render(); })
    );
  });

  $('#presetRow').addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const p = state.presets.find(x => x.id === del.dataset.del);
      state.presets = state.presets.filter(x => x.id !== del.dataset.del);
      persist();
      render();
      if (p) toast('Removed ' + p.name);
      return;
    }
    if (e.target.closest('#savePreset')) return savePresetSheet();
    const main = e.target.closest('[data-preset]');
    if (!main) return;
    const p = [...BUILTIN_PRESETS, ...state.presets].find(x => x.id === main.dataset.preset);
    if (!p) return;
    Object.assign(state, { work: p.work, rest: p.rest, rounds: p.rounds });
    persist();
    render();
  });

  $('#soundBtn').addEventListener('click', () => {
    state.sound = !state.sound;
    persist();
    render();
    if (state.sound) { beeper.unlock(); beeper.play('tick'); }
  });

  $('#startBtn').addEventListener('click', () => { beeper.unlock(); onStart(normalizeConfig(state)); });

  render();

  return {
    show() {
      document.body.classList.remove('locked');
      startMist($('#mist'));
      render();
    },
    hide() { stopMist(); },
  };
}
