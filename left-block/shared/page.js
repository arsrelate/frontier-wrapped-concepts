// Frontier Wrapped 2026 — chosen layout shell + helpers for the left-block graphics.
// Classic script (opens from file://). Exposes window.FTPage.
(function () {
'use strict';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isShot = new URLSearchParams(location.search).has('shot');
if (isShot) document.documentElement.classList.add('shot');

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = {
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t, s = 1.4) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  outExpo: t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
};
function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2D canvas sized to its box (DPR-aware). onResize({ctx,w,h,dpr}) */
function fitCanvas(canvas, onResize) {
  const ctx = canvas.getContext('2d');
  const st = { ctx, w: 0, h: 0, dpr: 1 };
  const apply = () => {
    const r = canvas.getBoundingClientRect();
    st.dpr = Math.min(2, devicePixelRatio || 1);
    st.w = Math.max(1, Math.round(r.width)); st.h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(st.w * st.dpr); canvas.height = Math.round(st.h * st.dpr);
    ctx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    onResize && onResize(st);
  };
  new ResizeObserver(apply).observe(canvas);
  apply();
  return st;
}

/** Pointer state relative to an element, with an idle "autopilot" so the art never sits still. */
function pointer(el) {
  const p = { x: 0, y: 0, nx: 0, ny: 0, inside: false, down: false, last: -1e9, clicks: [], vx: 0, vy: 0 };
  const set = e => {
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    p.vx = x - p.x; p.vy = y - p.y;
    p.x = x; p.y = y; p.nx = x / r.width - .5; p.ny = y / r.height - .5;
    p.last = performance.now();
  };
  el.addEventListener('pointerenter', e => { p.inside = true; set(e); p.vx = p.vy = 0; });
  el.addEventListener('pointermove', e => { p.inside = true; set(e); });
  el.addEventListener('pointerleave', () => { p.inside = false; p.down = false; });
  el.addEventListener('pointerdown', e => { p.down = true; set(e); p.clicks.push({ x: p.x, y: p.y, t: performance.now() }); el.setPointerCapture && el.setPointerCapture(e.pointerId); });
  addEventListener('pointerup', e => { if (p.down && e.pointerType !== 'mouse') p.inside = false; p.down = false; });
  p.idle = () => !p.inside || performance.now() - p.last > 2600;
  return p;
}

/* ---------------- shell ---------------- */
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const short = a => `${a.slice(0, 4)}…${a.slice(-4)}`;

function mount({ key, gl = false } = {}) {
  const A = '../../assets/chosen/';
  document.body.innerHTML = `
  <div class="frame">
    <section class="half art" data-art aria-label="Frontier Wrapped 2026">
      ${gl ? '<div class="gl" data-gl></div>' : '<canvas data-canvas aria-hidden="true"></canvas>'}
      <div class="fade"></div>
      <div class="title">
        <h1>Frontier Wrapped</h1>
        <div class="row"><span class="yr">2026</span><span class="lbl">Your best trades across <br><span>Solana, played back</span>.</span></div>
      </div>
    </section>
    <section class="half form-side">
      <img class="lockup" src="${A}ft-lockup.svg" alt="Frontier Traders" width="146" height="24">
      <div class="form-wrap">
        <div class="grp">
          <div class="lab">Your Solana wallets <img src="${A}info.svg" alt="" title="Paste any Solana wallet you trade from. Using FOMO, Axiom or pump.fun? Copy the embedded wallet address from the app."></div>
          <div class="chips" data-chips></div>
          <div class="fld-row">
            <label class="fld" data-fld><input data-input type="text" autocomplete="off" spellcheck="false" placeholder="Paste a Solana wallet address" aria-label="Solana wallet address"></label>
            <button class="plus" type="button" data-plus aria-label="Add wallet"><img src="${A}plus.svg" alt="" width="48" height="68"></button>
          </div>
          <div class="msg" data-msg role="status"></div>
        </div>
        <div class="grp">
          <div class="lab">X handle <span class="opt">optional</span></div>
          <label class="fld"><input type="text" autocomplete="off" spellcheck="false" placeholder="@yourhandle" aria-label="X handle (optional)"></label>
        </div>
        <div class="cta-grp">
          <button class="cta" type="button" data-cta aria-disabled="true">Generate my Wrapped</button>
          <p class="note">Read-only. No transaction signatures.</p>
        </div>
      </div>
      <p class="privacy">Your Wrapped stays private until you share it.</p>
    </section>
  </div>`;

  // form behaviour (brief §7: validate on paste, multiple wallets, CTA disabled until one valid wallet)
  const $ = s => document.querySelector(s);
  const input = $('[data-input]'), fld = $('[data-fld]'), msg = $('[data-msg]'), chips = $('[data-chips]'), cta = $('[data-cta]');
  const wallets = [];
  const say = t => { msg.textContent = t || ''; msg.classList.toggle('show', !!t); fld.classList.toggle('err', !!t); };
  const render = () => {
    chips.innerHTML = wallets.map((w, i) => `<div class="chip"><span>${short(w)}</span><button type="button" data-rm="${i}" aria-label="Remove wallet">×</button></div>`).join('');
    const ok = wallets.length > 0 || B58.test(input.value.trim());
    cta.classList.toggle('ready', ok); cta.setAttribute('aria-disabled', String(!ok));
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
  $('[data-plus]').addEventListener('click', () => { if (!commit()) input.focus(); });
  chips.addEventListener('click', e => { const i = e.target.dataset.rm; if (i != null) { wallets.splice(+i, 1); render(); } });
  cta.addEventListener('click', () => { if (cta.classList.contains('ready')) { commit(); cta.textContent = 'Scanning Solana…'; } });

  // review nav
  const V = [['v1-lattice', 'V1', 'Lattice'], ['v2-starburst', 'V2', 'Starburst'], ['v3-tunnel', 'V3', 'Tunnel'], ['v4-snowfall', 'V4', 'Snowfall'], ['v5-stage', 'V5', 'Stage'], ['v6-showreel', 'V6', 'Showreel'], ['v7-candles', 'V7', 'Candles'], ['v8-liquidity', 'V8', 'Liquidity']];
  const nav = document.createElement('nav');
  nav.className = 'vnav';
  nav.innerHTML = V.map(([k, n, name]) => `<a class="${k === key ? 'on' : ''}" href="../${k}/index.html" title="${name}">${n}</a>`).join('');
  document.body.appendChild(nav);

  const art = $('[data-art]');
  return { art, canvas: $('[data-canvas]'), gl: $('[data-gl]') };
}

// Facts on record for the year (brief §3; Season 1 dates from the FT banner)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const doy = (m, d) => MDAYS.slice(0, m).reduce((a, b) => a + b, 0) + d;
const dateOf = n => { n = Math.max(1, Math.min(365, Math.round(n))); let m = 0; while (n > MDAYS[m]) { n -= MDAYS[m]; m++; } return `${String(n).padStart(2, '0')} ${MONTHS[m]}`; };

// FT logomark bars (official logomark, 80×80 viewBox)
const FT_BARS = [[14.958, 8.119, 43.426, 14.08], [5.299, 19.376, 11.26, 53.798], [17.647, 31.997, 41.239, 37.958], [50.984, 31.997, 74.56, 37.958], [43.131, 43.266, 49.092, 71.73]];

window.FTPage = { mount, pointer, fitCanvas, rng, ease, clamp, lerp, reduced, isShot, MONTHS, MDAYS, doy, dateOf, FT_BARS };
})();
