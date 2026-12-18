# Interval Timer

Work / rest / rounds timer built for an iPhone in portrait or landscape. Visual
design is shared with the Hockey Prep app (same tokens, fonts and phase colors).
Plain ES modules, no build step, no dependencies.

## Run it

```
cd interval-timer
npm run serve      # then open http://localhost:8080
npm test           # engine unit tests (node:test, Node 20+)
```

Open it over http, not file://, because browsers block ES modules from file URLs.

## How it behaves

- Set active time, rest time and rounds. Each time has a Sec/Min toggle that
  sets the step size (5 s or 1 min, snapping to multiples). Tap a number to type
  it. Hold + or - to speed up.
- Start runs a 3 second get-ready countdown, then work, rest, work ... work.
  There is no rest after the last round. Rest 0:00 skips rest entirely.
- Pause/Resume button, or tap the big digits. Back restarts the current phase
  (or goes to the previous one in the first 2 seconds). Skip jumps ahead.
- Cues: a tick on each of the last 3 seconds, a rising double beep for work, a
  falling double beep for rest, a fanfare at the end. The screen also flashes,
  because iPhone mutes WebAudio on silent.
- Settings and saved presets live in localStorage (`intervalTimer.v1`).

## Layout

| File | Job |
| --- | --- |
| `js/engine.js` | Pure logic: segments, clock math, pause/skip/back, cue diffing. No DOM. Tested. |
| `js/audio.js` | WebAudio beeps and the screen wake lock. |
| `js/store.js` | localStorage load/save and the built-in presets. |
| `js/setup.js` | Setup screen: hero total, presets, steppers, edit sheets. |
| `js/run.js` | Running screen: digits, stats, dots, controls, end confirm. |
| `js/ui-kit.js` | Sheet, toast, flashes, press-and-hold, text fitter. |
| `js/mist.js` | Hero background animation. |
| `css/styles.css` | All styles. Tokens at the top mirror Hockey Prep. |

## Design notes for the next change

- **Time is wall-clock based.** `Session` stores elapsed ms and the clock time
  the current run began. Never count ticks. A suspended page then catches up on
  return, and `diffCues` plays one cue for where it landed.
- **The digits are fitted, not sized in CSS.** `createFitter` measures the text
  and sets the largest font size that fits the box. It re-runs when the
  character count changes or the box resizes (rotation). Do not hard-code a size.
- **Phase colors** come from `.live[data-phase]` custom properties
  (`--acc`, `--acc-bg`, `--acc-glow`, `--on-acc`). Add a phase there, not in JS.
- **Landscape** is one media query block near the end of `styles.css`.
- **Limits** (1 to 5999 s work, 0 to 5999 s rest, 1 to 99 rounds) live in
  `LIMITS` in `engine.js` and are enforced there.
- If you change the saved-state shape, keep reading old `intervalTimer.v1`
  data or convert it.
- Known platform limit: a locked iPhone screen suspends the page, so cues
  stop. The wake lock keeps the screen on while a workout runs; if the browser
  refuses it, the app shows a hint to set Auto-Lock to Never.
