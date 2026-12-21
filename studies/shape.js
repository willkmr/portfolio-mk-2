/* Bounded cut shapes: eight edge-to-edge cuts arranged so the colour only shows where they overlap most.
   The gradient map is shifted: up to four overlapping cuts stay paper, then yellow, coral, teal and the core.
   So the colour forms one closed shape (a band or a wedge) with prismatic edges, and never runs off the bottom of a section.
   Each line is [x, y, dir]: a point (fractions of the hero) and the line's direction in degrees.
   Each cut fills toward the shape's inside point C, so the fill side is worked out, not hand-set.
   The core (all eight overlapping) is ink, or a window onto the project's photo. Text over teal or the core flips to paper.
   Config (window.S): poses: { home: (w, h, i) => pose, project: (w, h, i) => pose }, projects, flipAt. */
(function () {
const R = Cuts.RISO, C = window.S, Q = C.quiet || 'rgba(0,0,0,0)';  // where too few cuts overlap: left clear, so the page shows through
const hero = document.getElementById('hero'), page = document.getElementById('page'), imgs = document.getElementById('imgs');
const field = new Cuts.Field(hero, { cuts: Array.from({ length: 8 }, () => ({ x: 0, n: 0 })), colors: [Q, Q, Q, Q, Q, R[1], R[2], R[3], R[4]] });
const rad = d => d * Math.PI / 180;

// Builders, in px; they return { c: [x, y], lines: [[x, y, dir] x 8] } in fractions of the hero.
const frac = (w, h, p) => ({ c: [p.c[0] / w, p.c[1] / h], lines: p.lines.map(([x, y, d]) => [x / w, y / h, d]) });
// A band: centre (cx, cy in fractions), direction a, core width W px, sliver s px, optional per-line angle nudges.
Cuts.band = (w, h, { cx, cy, a, W, s, fan = [0, 0, 0, 0, 0, 0, 0, 0] }) => {
  const X = cx * w, Y = cy * h, nx = -Math.sin(rad(a)), ny = Math.cos(rad(a)), lines = [];
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
    const o = side * (W / 2 + k * s);
    lines.push([X + o * nx, Y + o * ny, a + fan[(side < 0 ? 0 : 4) + k]]);
  }
  return frac(w, h, { c: [X, Y], lines });
};
// A wedge: apex (ax, ay in fractions), pointing along a, half-angle half, sliver angle step, optional apex nudges in px.
Cuts.wedge = (w, h, { ax, ay, a, half, step, nudge = [0, 0, 0, 0, 0, 0, 0, 0] }) => {
  const X = ax * w, Y = ay * h, lines = [];
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
    const d = a + side * (half + k * step), j = nudge[(side < 0 ? 0 : 4) + k];
    lines.push([X + j * -Math.sin(rad(a)), Y + j * Math.cos(rad(a)), d]);
  }
  const L = Math.min(w, h) * .3;
  return frac(w, h, { c: [X + L * Math.cos(rad(a)), Y + L * Math.sin(rad(a))], lines });
};

let view = 'home', shown = 0, cur = null, anim = null;
const pose = (v, i = shown) => C.poses[v](field.w, field.h, i, field.w < 640);
function apply() {
  const { w, h } = field; if (!w) return;
  const cx = cur.c[0] * w, cy = cur.c[1] * h;
  field.cuts.forEach((c, i) => {
    const [x, y, d] = cur.lines[i], X = x * w, Y = y * h;
    // Normal of the line, turned to face the shape's inside point.
    let n = d + 90; if ((cx - X) * Math.cos(rad(n)) + (cy - Y) * Math.sin(rad(n)) < 0) n += 180;
    c.px = X; c.py = Y; c.n = n;
  });
  field.invalidate();
}
function moveTo(p, dur = 1300, stagger = 60) {
  const from = { c: [...cur.c], lines: cur.lines.map(l => [...l]) }, t0 = performance.now(), id = anim = Symbol();
  if (Cuts.REDUCED) { cur = p; apply(); return; }
  const step = now => {
    if (anim !== id) return;
    const ec = Cuts.ease.inOut(Math.min(1, (now - t0) / dur));
    cur = { c: from.c.map((f, k) => f + (p.c[k] - f) * ec),
      lines: from.lines.map((f, i) => { const e = Cuts.ease.inOut(Math.max(0, Math.min(1, (now - t0 - (i % 4) * stagger) / dur)));
        return f.map((v, k) => v + (p.lines[i][k] - v) * e); }) };
    apply();
    if (now - t0 < dur + stagger * 3) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
field.on(k => {
  if (k === 'layout') { if (!anim) cur = pose(view); apply(); }
  if (k === 'draw' && field.cellList) {
    let d = ''; for (const c of field.cellList) if (c.d === 8) d += 'M' + c.p.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
    imgs.style.clipPath = d ? `path('${d}')` : 'inset(50%)';
  }
});
document.fonts.ready.then(() => field.layout());
cur = { c: [.5, .5], lines: Array.from({ length: 8 }, () => [0, 0, 0]) }; field.layout();
document.querySelectorAll('[data-flip]').forEach(el => field.flip(el, C.flipAt || 7));
field.tone(document.querySelectorAll('[data-tone]'), C.flipAt || 7);

const show = i => { shown = i; imgs.querySelectorAll('img').forEach((el, k) => el.classList.toggle('on', k === i)); };
function fill(i) {
  const p = C.projects[i], t = document.getElementById('ptitle');
  const html = p.t.map(s => `<span class="ln">${s}</span>`).join('');
  t.innerHTML = html; const f = document.createElement('div'); f.className = 'flip'; f.setAttribute('aria-hidden', 'true'); f.innerHTML = html; t.appendChild(f);
  field.flips.forEach(fl => { if (fl.el === t) fl.f = f; });
  document.querySelectorAll('[data-f]').forEach(el => el.textContent = el.dataset.f.replace(/\{(\w+)\}/g, (m, k) => p[k]));
  document.getElementById('nextname').textContent = C.projects[(i + 1) % C.projects.length].t.join(' ');
}
// go(0) index, go(n) project n.
const go = window.go = (v, i) => {
  if (typeof v === 'number') { i = Math.max(0, v - 1); v = v ? 'project' : 'home'; }
  if (v === 'project' && i == null) i = shown;
  if (v === view && (v === 'home' || i === shown)) return;
  view = v; page.classList.add('fading'); page.classList.toggle('project', v === 'project');
  if (v === 'project') show(i);
  moveTo(pose(v, i));
  setTimeout(() => {
    scrollTo(0, 0);
    if (v === 'project') fill(i);
    document.querySelectorAll('.v').forEach(el => el.classList.toggle('on', el.classList.contains('v-' + v)));
    field.measure(); field.applyTones(); field.applyFlips(field.cellList || []);
    requestAnimationFrame(() => page.classList.remove('fading'));
  }, 300);
};
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), g = e.target.closest('[data-go]');
  if (o) { e.preventDefault(); go('project', +o.dataset.open); }
  else if (g) { e.preventDefault(); go(g.dataset.go); }
  else if (e.target.closest('#next')) { e.preventDefault(); go('project', (shown + 1) % C.projects.length); }
});
})();
