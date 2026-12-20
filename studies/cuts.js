/* Cuts: edge-to-edge half-planes whose overlaps step through a palette (a gradient map).
   A cut is a straight line through a pivot (x, y) that runs from page edge to page edge.
   n is the direction the filled side faces, in degrees (0 = fill to the right, 90 = fill below).
   Every point is coloured by how many cuts cover it: 0 = page, 1..4 = the palette's steps.
   Drawing is a handful of polygons on a canvas that scrolls with its container, redrawn only when a cut moves. */
(function () {
const RISO = ['#f3efe6', '#f5c64f', '#ee6c4d', '#2f7c86', '#1b1a2e'];
const Q = new URLSearchParams(location.search);
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches && !Q.has('motion');
const MAXDPR = +Q.get('dpr') || 1.5;
const rad = d => d * Math.PI / 180;

function clip(poly, px, py, nx, ny) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = (a[0] - px) * nx + (a[1] - py) * ny, db = (b[0] - px) * nx + (b[1] - py) * ny;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
// Split the box into cells, each tagged with how many cuts cover it.
function cells(w, h, cuts) {
  let list = [{ p: [[0, 0], [w, 0], [w, h], [0, h]], d: 0 }];
  for (const c of cuts) {
    if (c.off) continue;
    const nx = Math.cos(rad(c.n)), ny = Math.sin(rad(c.n)), next = [];
    for (const cell of list) {
      const i = clip(cell.p, c.X, c.Y, nx, ny), o = clip(cell.p, c.X, c.Y, -nx, -ny);
      if (i.length > 2) next.push({ p: i, d: cell.d + 1 });
      if (o.length > 2) next.push({ p: o, d: cell.d });
    }
    list = next;
  }
  return list;
}
const ease = {
  inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  out: t => 1 - Math.pow(1 - t, 4),
};
const shortest = (from, to) => { let d = ((to - from) % 360 + 540) % 360 - 180; return from + d; };

class Field {
  constructor(el, opts = {}) {
    this.el = el; this.cuts = (opts.cuts || []).map(c => ({ x: 0, y: 0, n: 90, ...c }));
    this.colors = opts.colors || RISO; this.tile = opts.tile || 1200;
    this.tones = []; this.flips = []; this.hooks = []; this.tweens = new Map();
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    this.layer = document.createElement('div');
    this.layer.className = 'cuts-layer'; this.layer.setAttribute('aria-hidden', 'true');
    this.layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0';
    el.prepend(this.layer);
    this.canvases = []; this.visible = new Set();
    this.io = new IntersectionObserver(es => {
      es.forEach(e => e.isIntersecting ? this.visible.add(e.target) : this.visible.delete(e.target));
      this.invalidate();
    }, { rootMargin: '50% 0px' });
    new ResizeObserver(() => this.layout()).observe(el);
    this.layout();
  }
  layout() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.w = w; this.h = h; this.dpr = Math.min(devicePixelRatio || 1, MAXDPR);
    const n = Math.max(1, Math.ceil(h / this.tile));
    while (this.canvases.length > n) { const c = this.canvases.pop(); this.io.unobserve(c); this.visible.delete(c); c.remove(); }
    while (this.canvases.length < n) { const c = document.createElement('canvas'); c.style.cssText = 'position:absolute;left:0;display:block'; this.layer.appendChild(c); this.canvases.push(c); this.io.observe(c); }
    this.canvases.forEach((c, i) => {
      const top = i * this.tile, th = Math.min(this.tile, h - top);
      c._top = top; c._h = th;
      c.style.top = top + 'px'; c.style.width = w + 'px'; c.style.height = th + 'px';
      c.width = Math.round(w * this.dpr); c.height = Math.round(th * this.dpr); c._dirty = true;
    });
    this.hooks.forEach(f => f('layout', this));
    this.measure();
    this.drawNow();
  }
  // Pivot in px: fractions of the box plus optional px offsets, or absolute px (px/py).
  resolve() {
    for (const c of this.cuts) {
      // A cut can also be given by where it meets the top edge (x1) and the bottom edge (x2), filling to the right.
      if (c.x1 != null) { c.X = c.x1 * this.w; c.Y = 0; c.n = Math.atan2(-(c.x2 - c.x1) * this.w, this.h) * 180 / Math.PI; continue; }
      c.X = c.px != null ? c.px : c.x * this.w + (c.dx || 0);
      c.Y = c.py != null ? c.py : c.y * this.h + (c.dy || 0);
    }
  }
  depthAt(x, y) {
    let d = 0;
    for (const c of this.cuts) if (!c.off && (x - c.X) * Math.cos(rad(c.n)) + (y - c.Y) * Math.sin(rad(c.n)) >= 0) d++;
    return d;
  }
  redraw() { this.canvases.forEach(c => c._dirty = true); this.drawNow(); }
  invalidate() { this.canvases.forEach(c => c._dirty = true); if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.drawNow(); }); }
  drawNow() {
    if (!this.w) return;
    this.resolve();
    const list = cells(this.w, this.h, this.cuts);
    const max = list.reduce((m, c) => Math.max(m, c.d), 0);
    for (const cv of this.canvases) {
      if (!cv._dirty || (!this.visible.has(cv) && this.canvases.length > 1)) continue;
      cv._dirty = false;
      const g = cv.getContext('2d');
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, -cv._top * this.dpr);
      g.clearRect(0, cv._top, this.w, cv._h);
      for (let k = 1; k <= max; k++) {
        g.beginPath();
        for (const cell of list) {
          if (cell.d < k) continue;
          const p = cell.p; g.moveTo(p[0][0], p[0][1]);
          for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]);
          g.closePath();
        }
        g.fillStyle = this.colors[Math.min(k, this.colors.length - 1)];
        g.fill();
      }
    }
    this.cellList = list;
    this.applyTones(); this.applyFlips(list);
    this.hooks.forEach(f => f('draw', this));
    Cuts.frames++;
  }
  // Element boxes relative to the field, cached until the next layout.
  measure() {
    const r = this.el.getBoundingClientRect();
    const box = el => { const b = el.getBoundingClientRect(); return { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height }; };
    this.tones.forEach(t => t.box = box(t.el));
    this.flips.forEach(f => f.box = box(f.el));
    this.box = box;
  }
  // Text that sits on the colour: switches to the page colour where the cut beneath is deep.
  tone(els, at = 3) { [...els].forEach(el => this.tones.push({ el, at })); this.measure(); this.applyTones(); return this; }
  applyTones() {
    for (const t of this.tones) {
      if (!t.box) continue;
      const d = this.depthAt(t.box.x + t.box.w / 2, t.box.y + t.box.h / 2);
      t.el.classList.toggle('on-deep', d >= t.at);
    }
  }
  // A paper-coloured copy of the element, clipped to where the cuts are at least `at` deep.
  flip(el, at = 3) {
    const f = document.createElement('div'); f.className = 'flip'; f.setAttribute('aria-hidden', 'true');
    f.innerHTML = el.innerHTML; el.classList.add('flip-host'); el.appendChild(f);
    this.flips.push({ el, f, at }); this.measure(); return this;
  }
  applyFlips(list) {
    for (const fl of this.flips) {
      if (!fl.box) continue;
      const { x, y } = fl.box; let d = '';
      for (const cell of list) if (cell.d >= fl.at) d += 'M' + cell.p.map(p => (p[0] - x).toFixed(1) + ' ' + (p[1] - y).toFixed(1)).join('L') + 'Z';
      fl.f.style.clipPath = d ? `path('${d}')` : 'inset(50%)';
    }
  }
  on(f) { this.hooks.push(f); return this; }
  // Tween cuts to targets: [{n, x, y, px, py, x1, x2}, ...] (undefined entries are left alone).
  // stagger (ms) starts each cut a little after the one before it.
  to(targets, dur = 1100, fn = ease.inOut, stagger = 0) {
    if (REDUCED) { dur = 1; stagger = 0; }
    const P = ['n', 'x', 'y', 'dx', 'dy', 'x1', 'x2', 'px', 'py'];
    const start = performance.now();
    const from = this.cuts.map(c => { const o = {}; P.forEach(p => o[p] = c[p]); return o; });
    const goal = targets.map((t, i) => t && { ...from[i], ...t, n: t.n == null ? from[i].n : t.exact ? t.n : shortest(from[i].n, t.n) });
    const id = Symbol(); this.active = id;
    const total = dur + stagger * (targets.length - 1);
    return new Promise(res => {
      const step = now => {
        if (this.active !== id) return res();
        goal.forEach((g, i) => { if (!g) return; const c = this.cuts[i], f = from[i];
          const k = Math.max(0, Math.min(1, (now - start - i * stagger) / dur)), e = fn(k);
          for (const p of P) if (g[p] != null && f[p] != null) c[p] = f[p] + (g[p] - f[p]) * e; });
        this.invalidate();
        if (now - start < total) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
  }
  set(targets) { targets.forEach((t, i) => t && Object.assign(this.cuts[i], t)); this.invalidate(); }
}

// Runs fn(seconds) every frame while the element is on screen (and motion is allowed).
function loop(el, fn) {
  if (REDUCED) { fn(0); return; }
  let on = false, raf = 0; const t0 = performance.now();
  const tick = now => { fn((now - t0) / 1000); raf = on ? requestAnimationFrame(tick) : 0; };
  new IntersectionObserver(([e]) => { on = e.isIntersecting && !document.hidden; if (on && !raf) raf = requestAnimationFrame(tick); }).observe(el);
  document.addEventListener('visibilitychange', () => { on = !document.hidden; if (on && !raf) raf = requestAnimationFrame(tick); });
}

// ?fps=1 shows frames per second and how many times the cuts were redrawn each second.
if (Q.get('fps')) addEventListener('DOMContentLoaded', () => {
  const m = document.createElement('div');
  m.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;background:#1b1a2e;color:#f3efe6;font:600 11px/1 ui-monospace,monospace;padding:6px 8px;pointer-events:none';
  document.body.appendChild(m);
  let n = 0, last = performance.now(), d0 = 0;
  const f = now => { n++; if (now - last > 1000) { m.textContent = `${Math.round(n * 1000 / (now - last))} fps · ${Cuts.frames - d0} draws/s`; n = 0; last = now; d0 = Cuts.frames; } requestAnimationFrame(f); };
  requestAnimationFrame(f);
});

const Cuts = window.Cuts = { Field, loop, ease, RISO, REDUCED, frames: 0, Q };
})();
