/*
 * Beeps via WebAudio, no sound files. The AudioContext must be created or
 * resumed inside a tap, so call unlock() from Start / Resume / sound toggle.
 * iPhone mutes WebAudio when the ring switch is on silent; the screen flash
 * in the UI covers that case.
 */
export class Beeper {
  constructor(isEnabled) {
    this.isEnabled = isEnabled;
    this.ctx = null;
  }

  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = this.ctx || new AC();
      if (this.ctx.state !== 'running') this.ctx.resume();
    } catch (e) { /* audio is optional */ }
  }

  tone(freq, at, dur, gain = 0.2, type = 'square') {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.linearRampToValueAtTime(gain, at + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  play(cue) {
    if (!this.isEnabled() || !this.ctx) return;
    try {
      if (this.ctx.state !== 'running') this.ctx.resume();
      const t = this.ctx.currentTime + 0.01;
      switch (cue) {
        case 'tick':
        case 'start-ready':
          this.tone(880, t, 0.1);
          break;
        case 'start-work': // rising two-note GO
          this.tone(1320, t, 0.12, 0.22);
          this.tone(1760, t + 0.14, 0.3, 0.22);
          break;
        case 'start-rest': // falling, softer
          this.tone(660, t, 0.16, 0.2, 'triangle');
          this.tone(440, t + 0.18, 0.32, 0.2, 'triangle');
          break;
        case 'finish':
          [880, 1109, 1319].forEach((f, i) => this.tone(f, t + i * 0.16, 0.18, 0.22));
          this.tone(1760, t + 0.52, 0.7, 0.22);
          break;
        default:
      }
    } catch (e) { /* ignore */ }
  }
}

/** Screen wake lock while a workout is on screen. Returns false when unavailable. */
export function createKeepAwake() {
  let lock = null;
  let wanted = false;

  async function acquire() {
    try {
      if (!('wakeLock' in navigator)) return false;
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
      return true;
    } catch (e) {
      lock = null;
      return false;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (wanted && !document.hidden && !lock) acquire();
  });

  return {
    async request() { wanted = true; return acquire(); },
    release() {
      wanted = false;
      try { if (lock) lock.release(); } catch (e) { /* ignore */ }
      lock = null;
    },
  };
}
