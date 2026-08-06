// Arrow Escape / Arrow Exit / Memory Match — Phase 0 lift.
// Moved verbatim out of the old inline <script> block. Deliberately not
// refactored yet: this file is replaced wholesale in a later phase, and keeping
// it byte-identical here is what makes the toolchain switch verifiable.
// @ts-nocheck

import '@styles/arcade.css';
import './arrow-exit.css';
import * as save from '@core/save';
import * as audio from '@core/audio';
const SIZE = 640;
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
canvas.width = canvas.height = SIZE;

const DIRS = [ {dx:1,dy:0}, {dx:-1,dy:0}, {dx:0,dy:1}, {dx:0,dy:-1} ];
const PAD = 28;

let grid = 5, cell = 0, snakes = [], initial = null;
let hearts = 3, levelNum = 1, bestLevel = 1, totalArrows = 0;
let state = 'playing';           // playing | cleared | solved | failed
let shake = 0, flashT = 0, flashIds = [], hintId = -1, hintT = 0, winT = 0, hoverId = -1;

const key = p => p.c + ',' + p.r;
const inBounds = p => p.c >= 0 && p.r >= 0 && p.c < grid && p.r < grid;
const randInt = n => Math.floor(Math.random() * n);
function shuffle(a) { a = a.slice(); for (let i = a.length-1; i > 0; i--) { const j = randInt(i+1); [a[i],a[j]] = [a[j],a[i]]; } return a; }

function levelParams(n) {
  const size   = Math.min(5 + Math.floor((n - 1) / 2), 10);
  const maxLen = Math.min(2 + Math.floor((n - 1) / 2), 8);
  const count  = Math.min(4 + n, Math.floor(size * size * 0.34));
  return { size, count, minLen: 1, maxLen };
}

/* ---------------------------------------------------------------
   Generation, built backwards so the puzzle is always solvable.

   Arrows are inserted one at a time, and each new arrow's exit ray
   must be clear of every arrow already on the board. Arrows placed
   later are therefore extractable earlier — so reversing the
   insertion order yields a guaranteed-winnable solution.
   (Unchanged from the original — the solvability guarantee is intact.)
--------------------------------------------------------------- */
function generate(size, count, minLen, maxLen) {
  grid = size;
  const occ = new Map();
  const built = [];
  let guard = 0;

  while (built.length < count && guard++ < 6000) {
    const dir = DIRS[randInt(4)];
    const head = { c: randInt(size), r: randInt(size) };
    if (occ.has(key(head))) continue;

    // exit ray must be clear of everything already placed
    const ray = [];
    let p = { c: head.c + dir.dx, r: head.r + dir.dy }, clear = true;
    while (inBounds(p)) {
      if (occ.has(key(p))) { clear = false; break; }
      ray.push(key(p));
      p = { c: p.c + dir.dx, r: p.r + dir.dy };
    }
    if (!clear) continue;

    // Grow the body backwards from the head, never onto its own exit ray.
    // The first step back MUST be directly behind the head: that keeps the
    // final segment collinear with dir, so the arrowhead points exactly where
    // the arrow will actually travel. Any other first step draws a head that
    // lies about its exit direction.
    const raySet = new Set(ray);
    const cells = [head];
    const used = new Set([key(head)]);
    const want = minLen + randInt(maxLen - minLen + 1);
    let cur = head;

    if (want > 1) {
      const behind = { c: head.c - dir.dx, r: head.r - dir.dy };
      if (!inBounds(behind) || occ.has(key(behind))) continue;   // retry elsewhere
      cells.push(behind);
      used.add(key(behind));
      cur = behind;
    }

    for (let i = 2; i < want; i++) {
      const cands = shuffle(DIRS)
        .map(d => ({ c: cur.c + d.dx, r: cur.r + d.dy }))
        .filter(n => inBounds(n) && !occ.has(key(n)) && !used.has(key(n)) && !raySet.has(key(n)));
      if (!cands.length) break;
      cur = cands[0];
      cells.push(cur);
      used.add(key(cur));
    }

    cells.reverse();                                  // tail -> head
    const snake = { id: built.length, cells, dir, exiting: false, s: 0, done: false };
    for (const cl of cells) occ.set(key(cl), snake);
    built.push(snake);
  }

  // reverse insertion order == a valid extraction order
  built.forEach((s, i) => s.solutionRank = built.length - 1 - i);
  return built;
}

function occupancy() {
  const m = new Map();
  for (const s of snakes) {
    if (s.exiting || s.done) continue;
    for (const cl of s.cells) m.set(key(cl), s);
  }
  return m;
}

/* returns null if the arrow can leave, otherwise the arrow blocking it */
function blockerFor(snake) {
  const occ = occupancy();
  const head = snake.cells[snake.cells.length - 1];
  let p = { c: head.c + snake.dir.dx, r: head.r + snake.dir.dy };
  while (inBounds(p)) {
    const other = occ.get(key(p));
    if (other && other !== snake) return other;
    p = { c: p.c + snake.dir.dx, r: p.r + snake.dir.dy };
  }
  return null;
}

/* ---- persistence (key `arcade.exit`) ---- */
/* Persistence now goes through the shared save store (@core/save), which owns
   the migration from the old `arcade.exit` key. */
function saveState() {
  save.patch('arrow-exit', { level: levelNum, hearts: hearts, best: bestLevel });
}
function readState() {
  return save.get('arrow-exit');
}
function clearState() {
  save.resetGame('arrow-exit');
}

function loadLevel(n, fresh = true, heartsOverride) {
  levelNum = n;
  const { size, count, minLen, maxLen } = levelParams(n);
  if (fresh) {
    let made = generate(size, count, minLen, maxLen);
    let tries = 0;
    while (made.length < 3 && tries++ < 20) made = generate(size, count, minLen, maxLen);
    snakes = made;
    initial = JSON.stringify(snakes.map(s => ({ cells: s.cells, dir: s.dir, solutionRank: s.solutionRank })));
  } else {
    grid = size;
    snakes = JSON.parse(initial).map((s, i) => ({ ...s, id: i, exiting: false, s: 0, done: false }));
  }
  cell = (SIZE - PAD * 2) / grid;
  totalArrows = snakes.length;
  hearts = (heartsOverride != null && heartsOverride > 0) ? heartsOverride : 3;
  state = 'playing';
  hintId = -1; hintT = 0; winT = 0; flashT = 0; flashIds = [];
  hideOverlay();
  bestLevel = Math.max(bestLevel, levelNum);
  updateHud();
  saveState();
}

const centerOf = p => ({ x: PAD + p.c * cell + cell / 2, y: PAD + p.r * cell + cell / 2 });

function exitPath(snake) {
  const pts = snake.cells.map(centerOf);
  const head = snake.cells[snake.cells.length - 1];
  const steps = grid + snake.cells.length + 2;
  for (let i = 1; i <= steps; i++)
    pts.push(centerOf({ c: head.c + snake.dir.dx * i, r: head.r + snake.dir.dy * i }));
  return { pts, extLen: steps * cell, bodyLen: (snake.cells.length - 1) * cell };
}

function subPath(pts, a, b) {
  const out = [];
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    const seg = Math.hypot(q.x - p.x, q.y - p.y);
    if (seg === 0) continue;
    const s0 = acc, s1 = acc + seg;
    if (s1 >= a && s0 <= b) {
      const t0 = Math.max(0, (a - s0) / seg), t1 = Math.min(1, (b - s0) / seg);
      const A = { x: p.x + (q.x - p.x) * t0, y: p.y + (q.y - p.y) * t0 };
      const B = { x: p.x + (q.x - p.x) * t1, y: p.y + (q.y - p.y) * t1 };
      if (!out.length) out.push(A);
      out.push(B);
    }
    acc = s1;
  }
  return out;
}

function extract(snake) {
  snake.exiting = true;
  snake.s = 0;
  const e = exitPath(snake);
  snake.path = e.pts; snake.extLen = e.extLen; snake.bodyLen = e.bodyLen;
}

function tap(snake) {
  if (state !== 'playing' || snake.exiting || snake.done) return;
  const blocker = blockerFor(snake);
  if (!blocker) {
    extract(snake);
    hintId = -1;
    return;
  }
  hearts--;
  shake = 9;
  flashT = 0.5;
  flashIds = [snake.id, blocker.id];
  if (hearts <= 0) { state = 'failed'; showFail(); }
  updateHud();
  saveState();
}

function hint() {
  if (state !== 'playing') return;
  const live = snakes.filter(s => !s.exiting && !s.done);
  const free = live.filter(s => !blockerFor(s));
  if (!free.length) return;
  free.sort((a, b) => a.solutionRank - b.solutionRank);
  hintId = free[0].id;
  hintT = 1.6;
}

/* --- input --- */
function pick(mx, my) {
  const c = Math.floor((mx - PAD) / cell), r = Math.floor((my - PAD) / cell);
  if (c < 0 || r < 0 || c >= grid || r >= grid) return null;
  return occupancy().get(c + ',' + r) || null;
}
function toBoard(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (SIZE / rect.width),
    y: (e.clientY - rect.top) * (SIZE / rect.height),
  };
}
canvas.addEventListener('pointerdown', e => {
  if (state !== 'playing') return;            // overlays handle their own clicks
  const { x, y } = toBoard(e);
  const s = pick(x, y);
  if (s) tap(s);
});
canvas.addEventListener('pointermove', e => {
  const { x, y } = toBoard(e);
  const s = state === 'playing' ? pick(x, y) : null;
  hoverId = s ? s.id : -1;
  canvas.style.cursor = s ? 'pointer' : 'default';
});
canvas.addEventListener('pointerleave', () => { hoverId = -1; });
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'h') hint();
  if (k === 'r') loadLevel(levelNum, false);
});

/* --- loop --- */
function update(dt) {
  shake = Math.max(0, shake - dt * 30);
  flashT = Math.max(0, flashT - dt);
  hintT = Math.max(0, hintT - dt);
  if (hintT === 0) hintId = -1;

  for (const s of snakes) {
    if (!s.exiting || s.done) continue;
    s.s += cell * 15 * dt;
    if (s.s >= s.extLen) { s.done = true; s.exiting = false; updateHud(); }
  }

  // BUG FIX: require at least one arrow so a degenerate/empty board can't
  // vacuously "clear" and skip a level.
  if (state === 'playing' && snakes.length > 0 && snakes.every(s => s.done)) {
    state = 'cleared'; winT = 0.45;                 // brief celebration beat
  } else if (state === 'cleared') {
    winT -= dt;
    if (winT <= 0) { state = 'solved'; showSolved(); }
  }
}

/* -----------------------------------------------------------------
   Arrow rendering. The head is ALWAYS built from s.dir — the true exit
   direction — so it can never disagree with where the arrow travels.
   The body may bend, but the final head mark is derived purely from dir.
------------------------------------------------------------------ */
function drawSnake(s, st) {
  const pts = s.exiting ? subPath(s.path, s.s, s.s + s.bodyLen) : s.cells.map(centerOf);
  if (!pts.length) return;

  const h = pts[pts.length - 1];
  const ax = s.dir.dx, ay = s.dir.dy, px = -ay, py = ax;   // dir + its perpendicular

  const W       = cell * 0.28;   // thick rounded shaft
  const headLen = cell * 0.42;   // tip reach forward of the base
  const wing    = cell * 0.30;   // half-width of the head
  const bx = h.x - ax * cell * 0.04, by = h.y - ay * cell * 0.04;  // head base center

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const buildShaft = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) ctx.lineTo(pts[i].x, pts[i].y);
    // stop just short of the head so the round cap tucks under the arrowhead
    ctx.lineTo(h.x - ax * cell * 0.14, h.y - ay * cell * 0.14);
  };
  // INVARIANT: head geometry comes only from s.dir (ax/ay/px/py).
  const buildHead = () => {
    ctx.beginPath();
    ctx.moveTo(bx + ax * headLen, by + ay * headLen);         // tip (points along dir)
    ctx.lineTo(bx + px * wing,   by + py * wing);             // one wing
    ctx.lineTo(bx - px * wing,   by - py * wing);             // other wing
    ctx.closePath();
  };

  // 1) body + soft depth / glow via the shadow (grounds idle, halos accent states)
  ctx.save();
  ctx.shadowColor   = st.glow;
  ctx.shadowBlur    = st.glowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = st.offY;
  ctx.strokeStyle = st.base;
  ctx.fillStyle   = st.base;
  ctx.lineWidth   = W;
  buildShaft(); ctx.stroke();
  buildHead();  ctx.fill();
  ctx.lineWidth = cell * 0.06; ctx.stroke();   // soften the head's corners
  ctx.restore();

  // 2) centered gloss highlight for a glassy, tube-like depth (no shadow)
  ctx.save();
  ctx.strokeStyle = st.gloss;
  ctx.lineWidth   = W * 0.34;
  buildShaft(); ctx.stroke();
  ctx.restore();
}

/* Dashed trace of where the hovered arrow would travel. Intentionally neutral:
   it answers "where does this go", never "is it clear" — that's the puzzle. */
function drawTrace(s) {
  const head = s.cells[s.cells.length - 1];
  const from = centerOf(head);
  const edge = centerOf({
    c: head.c + s.dir.dx * (grid + 1),
    r: head.r + s.dir.dy * (grid + 1),
  });
  ctx.save();
  ctx.setLineDash([cell * 0.12, cell * 0.16]);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(47,107,255,.38)';
  ctx.lineWidth = cell * 0.07;
  ctx.beginPath();
  ctx.moveTo(from.x + s.dir.dx * cell * 0.42, from.y + s.dir.dy * cell * 0.42);
  ctx.lineTo(edge.x, edge.y);
  ctx.stroke();
  ctx.restore();
}

function draw() {
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD * 0.5, PAD * 0.5, SIZE - PAD, SIZE - PAD);
  ctx.clip();

  // faint dot grid so the lanes read even where the board is empty
  ctx.fillStyle = '#e9ebf1';
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const p = centerOf({ c, r });
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, cell * 0.026), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const hovered = state === 'playing' && hoverId >= 0
    ? snakes.find(s => s.id === hoverId && !s.done && !s.exiting)
    : null;
  if (hovered) drawTrace(hovered);

  for (const s of snakes) {
    if (s.done) continue;
    let st;
    const blockFlash = flashT > 0 && flashIds.includes(s.id);
    if (blockFlash) {
      const on = Math.floor(flashT * 12) % 2;
      st = { base: on ? '#e03131' : '#14161c', glow: 'rgba(224,49,49,0.55)',
             glowBlur: cell * 0.30, offY: 0, gloss: 'rgba(255,255,255,0.18)' };
    } else if (s.id === hintId) {                       // accent pulse
      const pulse = 0.5 + 0.5 * Math.sin((1.6 - hintT) * 10);
      st = { base: '#2f6bff', glow: 'rgba(47,107,255,' + (0.30 + 0.5 * pulse).toFixed(3) + ')',
             glowBlur: cell * (0.18 + 0.24 * pulse), offY: 0, gloss: 'rgba(255,255,255,0.34)' };
    } else if (hovered && s.id === hovered.id) {        // accent + soft glow
      st = { base: '#2f6bff', glow: 'rgba(47,107,255,0.60)',
             glowBlur: cell * 0.34, offY: 0, gloss: 'rgba(255,255,255,0.34)' };
    } else {                                            // idle dark ink w/ depth
      st = { base: '#14161c', glow: 'rgba(18,20,28,0.28)',
             glowBlur: cell * 0.10, offY: cell * 0.05, gloss: 'rgba(255,255,255,0.16)' };
    }
    drawSnake(s, st);
  }
  ctx.restore();
  ctx.restore();
}

function updateHud() {
  document.getElementById('chipLevel').textContent = levelNum;
  document.getElementById('chipBest').textContent  = bestLevel;
  const left = snakes.filter(s => !s.done).length;
  document.getElementById('chipLeft').textContent  = left;
  document.getElementById('hearts').innerHTML =
    [0,1,2].map(i => `<span class="${i < hearts ? '' : 'gone'}">❤️</span>`).join('');
}

/* ---- overlays (completion + fail route through HTML, never canvas text) ---- */
const overlay   = document.getElementById('overlay');
const ovTitle   = document.getElementById('ovTitle');
const ovSub     = document.getElementById('ovSub');
const ovStats   = document.getElementById('ovStats');
const ovActions = document.getElementById('ovActions');

function hideOverlay() { overlay.hidden = true; overlay.classList.remove('show'); ovActions.innerHTML = ''; ovStats.innerHTML = ''; }

function statCell(value, label) {
  return `<div class="stat"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
}

function showSolved() {
  ovTitle.textContent = 'Solved!';
  ovSub.textContent = 'Level ' + levelNum + ' cleared.';
  ovStats.innerHTML =
    statCell(levelNum, 'Level') +
    statCell(hearts, 'Hearts') +
    statCell(totalArrows, 'Arrows');
  ovActions.innerHTML = '';
  const next = document.createElement('button');
  next.className = 'btn btn-primary';
  next.textContent = 'Next Level →';
  next.onclick = () => loadLevel(levelNum + 1, true);
  const replay = document.createElement('button');
  replay.className = 'btn';
  replay.textContent = 'Replay';
  replay.onclick = () => loadLevel(levelNum, false);
  ovActions.append(next, replay);
  overlay.hidden = false; overlay.classList.add('show');
}

function showFail() {
  ovTitle.textContent = 'Out of hearts';
  ovSub.textContent = 'The path stayed blocked. Try this level again.';
  ovStats.innerHTML =
    statCell(levelNum, 'Level') +
    statCell(bestLevel, 'Best') +
    statCell(totalArrows, 'Arrows');
  ovActions.innerHTML = '';
  const retry = document.createElement('button');
  retry.className = 'btn btn-primary';
  retry.textContent = 'Retry';
  retry.onclick = () => loadLevel(levelNum, false);
  const home = document.createElement('a');
  home.className = 'btn';
  home.href = '../index.html';
  home.textContent = 'Home';
  ovActions.append(retry, home);
  overlay.hidden = false; overlay.classList.add('show');
}

/* ---- control buttons ---- */
document.getElementById('btnHint').onclick    = () => hint();
document.getElementById('btnRestart').onclick = () => loadLevel(levelNum, false);
document.getElementById('btnReset').onclick   = () => {
  clearState();
  bestLevel = 1;
  loadLevel(1, true);
};

let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

/* ---- boot: resume the saved level (regenerate a fresh solvable board) ---- */
(function boot() {
  const saved = readState();
  let startLevel = 1, startHearts = 3;
  if (saved) {
    startLevel  = (saved.level  && saved.level  > 0) ? saved.level  : 1;
    startHearts = (saved.hearts && saved.hearts > 0) ? saved.hearts : 3;
    bestLevel   = (saved.best   && saved.best   > 0) ? saved.best   : startLevel;
  }
  bestLevel = Math.max(bestLevel, startLevel);
  loadLevel(startLevel, true, startHearts);
  requestAnimationFrame(loop);
})();


audio.installUnlockHandler();
