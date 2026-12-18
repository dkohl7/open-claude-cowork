import { loadState, saveState } from './store.js';
import { Beeper, createKeepAwake } from './audio.js';
import { initSheet } from './ui-kit.js';
import { createSetup } from './setup.js';
import { createRun } from './run.js';

const state = loadState();
const beeper = new Beeper(() => state.sound);
const awake = createKeepAwake();

initSheet();

let setup;
const run = createRun({ beeper, awake, onClose: () => setup.show() });
setup = createSetup({
  state,
  persist: () => saveState(state),
  beeper,
  onStart: config => { setup.hide(); run.open(config); },
});
setup.show();
