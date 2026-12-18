/* Small DOM helpers shared by the setup and run views. */

export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = s =>
  String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function reducedMotion() {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
}

/* ---- toast ---- */
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ---- full-screen flashes (a visual stand-in for the beep) ---- */
function pulse(id) {
  if (reducedMotion()) return;
  const g = document.getElementById(id);
  g.classList.remove('on');
  void g.offsetWidth; // restart the animation
  g.classList.add('on');
}
export const cueFlash = () => pulse('cueflash');
export const goalFlash = () => pulse('goalflash');

/* ---- bottom sheet ---- */
let onSheetClose = null;

export function openSheet(node, { onClose } = {}) {
  $('#sheet').replaceChildren(node);
  $('#modal').classList.add('open');
  onSheetClose = onClose || null;
}

export function closeSheet() {
  $('#modal').classList.remove('open');
  $('#sheet').replaceChildren();
  const cb = onSheetClose;
  onSheetClose = null;
  if (cb) cb();
}

export function sheetOpen() {
  return $('#modal').classList.contains('open');
}

export function initSheet() {
  $('#modal').addEventListener('click', e => { if (e.target === e.currentTarget) closeSheet(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });
}

/*
 * Press-and-hold auto repeat for the +/- buttons. Fires once on press, then
 * repeats faster the longer it is held. A keyboard activation (click with
 * detail 0) steps once.
 */
export function holdRepeat(btn, fn) {
  let timer = null;
  const stop = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const loop = delay => { timer = setTimeout(() => { fn(); loop(Math.max(60, delay * 0.72)); }, delay); };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); stop(); fn(); loop(420); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => btn.addEventListener(t, stop));
  btn.addEventListener('click', e => { if (e.detail === 0) fn(); });
}

/* Largest font size that fits `el` inside `box`. Re-run when text or size changes. */
export function createFitter(box, textEl, { max = 900, fill = 0.96 } = {}) {
  const REF = 200;
  function fit() {
    const bw = box.clientWidth;
    const bh = box.clientHeight;
    if (!bw || !bh) return;
    textEl.style.fontSize = REF + 'px';
    const w = textEl.offsetWidth;
    const h = textEl.offsetHeight;
    if (!w || !h) return;
    textEl.style.fontSize = Math.min(max, REF * Math.min((bw * fill) / w, (bh * fill) / h)) + 'px';
  }
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(box);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  return fit;
}
