// Frontier Wrapped 2026 — shared hero kit. Classic script (works from file://): exposes window.FTKit.
(function () {
'use strict';
// Frontier Wrapped 2026 — shared hero kit (top bar, wallet panel, odometer, canvas helpers)

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isShot = new URLSearchParams(location.search).has('shot');
if (isShot) document.documentElement.classList.add('shot'), document.body.classList.add('shot');

const ease = {
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t, s = 1.4) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  inCubic: t => t * t * t,
};
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Canvas sized to its CSS box with DPR; calls onResize({w,h,dpr}) */
function fitCanvas(canvas, onResize) {
  const ctx = canvas.getContext('2d');
  const state = { ctx, w: 0, h: 0, dpr: 1 };
  const apply = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    state.w = Math.max(1, Math.round(r.width));
    state.h = Math.max(1, Math.round(r.height));
    state.dpr = dpr;
    canvas.width = Math.round(state.w * dpr);
    canvas.height = Math.round(state.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    onResize && onResize(state);
  };
  new ResizeObserver(apply).observe(canvas);
  apply();
  return state;
}

/** Brand stroke: square-ended dash centred at (x,y) */
function stroke(ctx, x, y, len, ang, w) {
  const c = Math.cos(ang) * len / 2, s = Math.sin(ang) * len / 2;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x - c, y - s);
  ctx.lineTo(x + c, y + s);
  ctx.stroke();
}

/** Fit a single-line element's font-size so it spans its container width */
function fitText(el, { min = 40, max = 420, ratio = 1 } = {}) {
  const run = () => {
    const box = el.parentElement.getBoundingClientRect().width * ratio;
    el.style.fontSize = '100px';
    el.style.whiteSpace = 'nowrap';
    el.style.display = 'inline-block';
    const w = el.getBoundingClientRect().width;
    el.style.display = '';
    el.style.fontSize = clamp((100 * box) / w, min, max).toFixed(2) + 'px';
  };
  document.fonts.ready.then(run);
  new ResizeObserver(run).observe(el.parentElement);
  run();
}

/* ---------------- Top bar ---------------- */
function mountTopbar(el, tag = 'Frontier Traders · Wrapped') {
  el.classList.add('topbar');
  el.innerHTML = `
    <a href="#" aria-label="Frontier Traders"><img class="lockup" src="../assets/ft-lockup-white.svg" alt="Frontier Traders"></a>
    <div class="tag"><span class="hide-sm">Season 1</span><span class="sep hide-sm"></span><span>${tag}</span></div>`;
}

/* ---------------- Odometer: "2026" ticks in as a counter ---------------- */
function odometer(el, value = '2026', { delay = 250, duration = 1500, stagger = 110 } = {}) {
  el.classList.add('odo');
  el.setAttribute('aria-label', value);
  el.innerHTML = '';
  const reels = [];
  [...value].forEach((ch, i) => {
    const d = document.createElement('span');
    d.className = 'digit';
    d.setAttribute('aria-hidden', 'true');
    const reel = document.createElement('span');
    reel.className = 'reel';
    const target = +ch;
    // spin through 1–2 full cycles then land on target
    const loops = 1 + (i % 2);
    const seq = [];
    for (let k = 0; k < loops * 10 + target + 1; k++) seq.push(k % 10);
    reel.innerHTML = seq.map(n => `<span>${n}</span>`).join('');
    d.appendChild(reel);
    el.appendChild(d);
    reels.push({ reel, steps: seq.length - 1, i });
  });
  if (reduced || isShot) { reels.forEach(r => (r.reel.style.transform = `translateY(-${r.steps}em)`)); return Promise.resolve(); }
  const t0 = performance.now() + delay;
  return new Promise(res => {
    const tick = now => {
      let done = true;
      reels.forEach(r => {
        const t = clamp((now - t0 - r.i * stagger) / duration);
        if (t < 1) done = false;
        r.reel.style.transform = `translateY(-${(ease.outExpo(t) * r.steps).toFixed(3)}em)`;
      });
      done ? res() : requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/* ---------------- Wallet panel (brief §7 copy, paste-ready) ---------------- */
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const short = a => `${a.slice(0, 4)}…${a.slice(-4)}`;
const lockIco = `<svg width="12" height="13" viewBox="0 0 12 13" fill="none" aria-hidden="true"><rect x="1" y="5.5" width="10" height="7" stroke="currentColor"/><path d="M3.5 5.5V3.5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor"/></svg>`;
const gridIco = `<span class="grid-ico" aria-hidden="true">${'<i></i>'.repeat(9)}</span>`;

function mountWalletPanel(el, { withHandle = true, compactHelper = false, caret = false } = {}) {
  el.innerHTML = `
    <div class="panel" data-panel>
      <div class="row-head"><span class="mono">Your wallets</span><span class="mono" style="color:var(--grey-2)">Solana</span></div>
      <div class="chips" data-chips></div>
      <div class="field" data-field>
        ${caret ? '<span class="caret" data-caret aria-hidden="true"></span>' : ''}
        <input data-input type="text" inputmode="text" autocomplete="off" spellcheck="false" placeholder="Paste a Solana wallet address" aria-label="Solana wallet address">
        <button class="field-btn" data-paste type="button">Paste</button>
      </div>
      <div class="field-msg" data-msg role="status"></div>
      <div class="actions">
        <button class="link-btn" data-add type="button"><span class="plus">+</span>Add wallet</button>
        <button class="link-btn dim" data-connect type="button">Connect wallet</button>
      </div>
      <p class="helper">${compactHelper ? 'Trade on FOMO, Axiom or pump.fun? Paste the embedded wallet address from the app.' : 'Trade on FOMO, Axiom or pump.fun? Those apps can use an embedded wallet. Copy its address from the app and paste it here.'}</p>
      ${withHandle === true ? `
      <div class="divider"></div>
      <div class="label-inline"><span class="mono">X handle</span><span class="mono" style="color:var(--grey-2)">Optional</span></div>
      <div class="field"><input type="text" placeholder="@yourhandle" aria-label="X handle (optional)" autocomplete="off" spellcheck="false"></div>` : ''}
      ${withHandle === 'collapsed' ? `
      <div class="divider"></div>
      <div data-handle-wrap>
        <button class="link-btn dim" data-handle-open type="button"><span class="plus">+</span>Add your X handle <span class="mono" style="color:var(--grey-2);margin-left:6px">Optional</span></button>
        <div class="field" data-handle-field hidden><input type="text" placeholder="@yourhandle" aria-label="X handle (optional)" autocomplete="off" spellcheck="false"></div>
      </div>` : ''}
      <p class="readonly">${lockIco}<span>Read-only. We read public on-chain activity only. You will never be asked to sign a transaction.</span></p>
    </div>
    <button class="cta" data-cta type="button" aria-disabled="true"><span>Generate my Wrapped</span>${gridIco}</button>
    <p class="privacy">Opt-in. Nothing is posted or shown publicly unless you share it.</p>`;

  const $ = s => el.querySelector(s);
  const input = $('[data-input]'), field = $('[data-field]'), msg = $('[data-msg]'), chips = $('[data-chips]'), cta = $('[data-cta]');
  const wallets = [];
  const say = (t) => { msg.textContent = t || ''; msg.classList.toggle('show', !!t); field.classList.toggle('is-error', !!t); };
  const render = () => {
    chips.innerHTML = wallets.map((w, i) => `<div class="chip"><span class="addr"><span class="ok"></span>${short(w)}</span><button type="button" data-rm="${i}" aria-label="Remove wallet">×</button></div>`).join('');
    const ready = wallets.length > 0 || B58.test(input.value.trim());
    cta.classList.toggle('ready', ready);
    cta.setAttribute('aria-disabled', String(!ready));
  };
  const commit = () => {
    const v = input.value.trim();
    if (!v) return false;
    if (!B58.test(v)) { say('That does not look like a Solana address. Check it and paste again.'); return false; }
    if (wallets.includes(v)) { say('That wallet is already added.'); return false; }
    wallets.push(v); input.value = ''; say(''); render(); return true;
  };
  input.addEventListener('input', () => { say(''); render(); });
  input.addEventListener('paste', () => setTimeout(() => { const v = input.value.trim(); if (v && !B58.test(v)) say('That does not look like a Solana address. Check it and paste again.'); render(); }));
  input.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
  $('[data-add]').addEventListener('click', () => { if (!commit()) input.focus(); });
  $('[data-paste]').addEventListener('click', async () => { try { input.value = await navigator.clipboard.readText(); input.dispatchEvent(new Event('input')); } catch { input.focus(); } });
  chips.addEventListener('click', e => { const i = e.target.dataset.rm; if (i != null) { wallets.splice(+i, 1); render(); } });
  const hOpen = $('[data-handle-open]');
  if (hOpen) hOpen.addEventListener('click', () => { hOpen.hidden = true; const f = $('[data-handle-field]'); f.hidden = false; f.querySelector('input').focus(); });
  cta.addEventListener('click', () => { if (cta.classList.contains('ready')) { commit(); cta.querySelector('span').textContent = 'Scanning Solana…'; } });
  render();
  return { panel: $('[data-panel]'), input, field, cta };
}

/* ---------------- Board navigation (review chrome only) ---------------- */
function mountNav(current) {
  const items = [['01', 'assembly'], ['02', 'trails'], ['03', 'replay'], ['04', 'unwrap'], ['05', 'stage'], ['06', 'arena']];
  const nav = document.createElement('nav');
  nav.className = 'concept-nav';
  nav.innerHTML = `<a href="../index.html">Board</a>` + items.map(([n, k]) => `<a class="${k === current ? 'on' : ''}" href="../${n}-${k}/index.html">${n} ${k}</a>`).join('');
  document.body.appendChild(nav);
}

window.FTKit = { reduced, isShot, ease, clamp, lerp, rng, fitCanvas, stroke, fitText, mountTopbar, odometer, gridIco, mountWalletPanel, mountNav };
})();
