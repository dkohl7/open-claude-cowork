/*
 * Saved settings and presets, kept in this browser's localStorage.
 * Every access is wrapped: storage can be missing or throw (private mode,
 * sandboxed frame), and the app must still work without it.
 * If you change the shape, keep reading the old keys or convert them.
 */
import { normalizeConfig, DEFAULT_CONFIG } from './engine.js';

const KEY = 'intervalTimer.v1';
export const MAX_PRESETS = 12;

function cleanPreset(p) {
  if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name.trim()) return null;
  return { id: String(p.id || 'p' + Date.now()), name: p.name.trim().slice(0, 24), ...normalizeConfig(p) };
}

export function loadState() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* use defaults */ }
  const r = raw && typeof raw === 'object' ? raw : {};
  const unit = r.unit && typeof r.unit === 'object' ? r.unit : {};
  return {
    ...normalizeConfig({ ...DEFAULT_CONFIG, ...r }),
    unit: { work: unit.work === 'min' ? 'min' : 'sec', rest: unit.rest === 'min' ? 'min' : 'sec' },
    sound: r.sound !== false,
    presets: (Array.isArray(r.presets) ? r.presets : []).map(cleanPreset).filter(Boolean).slice(0, MAX_PRESETS),
  };
}

export function saveState(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

/** Built-in presets. Values come from the Hockey Prep conditioning plan. */
export const BUILTIN_PRESETS = Object.freeze([
  { id: 'tabata', name: 'Tabata', work: 20, rest: 10, rounds: 8 },
  { id: 'sprints', name: 'Sprints', work: 15, rest: 45, rounds: 10 },
  { id: 'shifts', name: 'Shifts', work: 40, rest: 120, rounds: 6 },
  { id: 'long', name: 'Long shifts', work: 90, rest: 150, rounds: 6 },
  { id: 'norwegian', name: 'Norwegian 4x4', work: 240, rest: 120, rounds: 4 },
]);
