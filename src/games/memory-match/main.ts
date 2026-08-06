import '@styles/arcade.css';
import './memory-match.css';

import * as save from '@core/save';
import * as audio from '@core/audio';
import * as haptics from '@core/haptics';
import { Hud } from '@core/ui/hud';
import { Overlay } from '@core/ui/overlay';
import { Stopwatch, formatTime, createLoop } from '@core/loop';
import { mulberry32, randomSeed, shuffle } from '@core/rng';

/**
 * Memory Match stays DOM rather than moving into Phaser: the card flip is a CSS
 * 3D transform, which the compositor animates for free. Reimplementing that on
 * a canvas would cost bundle size and look worse.
 */

/** [rows, cols] — product must be even. */
const LEVELS: readonly (readonly [number, number])[] = [
  [4, 4], // 16 cards / 8 pairs
  [4, 5], // 20 / 10
  [5, 6], // 30 / 15
  [6, 6], // 36 / 18 (cap)
];

// NOTE: several of these are near-identical at card size on some platforms
// (🍋/🍊, ⭐/🌙) and a few render as text rather than emoji on older Android.
// Swapping the deck for inline SVG symbols is queued behind a design sign-off.
const SYMBOLS = [
  '🍎', '🍊', '🍋', '🍇', '🍓', '🍑', '🍒', '🥝',
  '⭐', '🌙', '☀️', '⚡', '🔥', '💧', '🍀', '🌸',
  '🎈', '🎲', '🎯', '🎸', '🚀', '⚓', '🔔', '🎁',
  '🐶', '🐱', '🦊', '🐼', '🐨', '🐸', '🦋', '🐙',
] as const;

const MISMATCH_MS = 700;

interface Card {
  sym: string;
  matched: boolean;
  el: HTMLButtonElement;
}

const boardEl = document.getElementById('board') as HTMLDivElement;
const stageEl = document.getElementById('stage') as HTMLDivElement;
const hudEl = document.getElementById('hud') as HTMLDivElement;
const btnRestart = document.getElementById('btnRestart') as HTMLButtonElement;
const btnReset = document.getElementById('btnReset') as HTMLButtonElement;

const hud = new Hud(hudEl);
hud.addChips([
  { key: 'level', label: 'Level', value: 1 },
  { key: 'moves', label: 'Moves', value: 0 },
  { key: 'time', label: 'Time', value: '0:00' },
]);
hud.addChips(
  [
    { key: 'bestMoves', label: 'Best moves', value: '—' },
    { key: 'bestTime', label: 'Best time', value: '—' },
  ],
  'right',
);

const overlay = new Overlay(stageEl);
const watch = new Stopwatch();

let cards: Card[] = [];
let firstIdx: number | null = null;
let lock = false;
let moves = 0;
let matched = 0;
let started = false;

/**
 * The pending mismatch flip-back, held so it can be cancelled.
 * The original fired a bare setTimeout; tapping fast during that window could
 * leave a card face-up that the model believed was face-down.
 */
let mismatchTimer: ReturnType<typeof setTimeout> | null = null;

function level(): number {
  return save.get('memory-match').level;
}

function gridOf(l: number): readonly [number, number] {
  return LEVELS[Math.min(Math.max(l, 0), LEVELS.length - 1)] as readonly [number, number];
}

function gridKey(l: number): string {
  const [r, c] = gridOf(l);
  return `${r}x${c}`;
}

function resolveMismatch(): void {
  if (mismatchTimer === null) return;
  clearTimeout(mismatchTimer);
  mismatchTimer = null;
}

function buildLevel(): void {
  resolveMismatch();

  const l = level();
  const [rows, cols] = gridOf(l);
  const pairs = (rows * cols) / 2;

  const rng = mulberry32(randomSeed());
  const deck = shuffle(rng, SYMBOLS.slice(0, pairs).flatMap((s) => [s, s]));

  boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  boardEl.replaceChildren();

  cards = deck.map((sym, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'mem-card';
    el.setAttribute('role', 'gridcell');
    el.setAttribute('aria-label', `Card ${i + 1}, face down`);
    el.innerHTML = `
      <span class="mem-card-inner">
        <span class="mem-card-face mem-card-back"><span class="glyph">?</span></span>
        <span class="mem-card-face mem-card-front"></span>
      </span>`;
    el.addEventListener('click', () => onFlip(i));
    boardEl.append(el);
    return { sym, matched: false, el };
  });

  firstIdx = null;
  lock = false;
  moves = 0;
  matched = 0;
  started = false;
  watch.pause();
  watch.reset();

  updateHud();
}

function faceUp(card: Card, up: boolean): void {
  const front = card.el.querySelector<HTMLElement>('.mem-card-front');
  if (front) front.textContent = up ? card.sym : '';
  card.el.classList.toggle('flipped', up);
  card.el.setAttribute(
    'aria-label',
    up ? `Card showing ${card.sym}` : `Card, face down`,
  );
}

function onFlip(i: number): void {
  const card = cards[i];
  if (!card || lock || card.matched || card.el.classList.contains('flipped')) return;

  // A tap during the mismatch window resolves it immediately rather than
  // racing it — this is what kept the board and the model in sync.
  if (mismatchTimer !== null) {
    resolveMismatch();
    flipDownPair();
  }

  audio.unlock();

  if (!started) {
    started = true;
    watch.start();
  }

  faceUp(card, true);
  audio.play('flip');
  haptics.tap();

  if (firstIdx === null) {
    firstIdx = i;
    return;
  }

  const first = cards[firstIdx];
  if (!first) {
    firstIdx = null;
    return;
  }

  moves++;
  updateHud();

  if (first.sym === card.sym) {
    first.matched = card.matched = true;
    for (const c of [first, card]) {
      c.el.classList.add('matched', 'pop');
      c.el.disabled = true;
      setTimeout(() => c.el.classList.remove('pop'), 460);
    }
    matched += 2;
    firstIdx = null;
    audio.play('match');
    haptics.success();
    if (matched === cards.length) win();
    return;
  }

  lock = true;
  const a = first;
  const b = card;
  a.el.classList.add('wrong');
  b.el.classList.add('wrong');
  audio.play('mismatch');
  haptics.fail();

  pendingPair = [a, b];
  mismatchTimer = setTimeout(() => {
    mismatchTimer = null;
    flipDownPair();
  }, MISMATCH_MS);
}

let pendingPair: [Card, Card] | null = null;

function flipDownPair(): void {
  if (!pendingPair) return;
  for (const c of pendingPair) {
    c.el.classList.remove('wrong');
    faceUp(c, false);
  }
  pendingPair = null;
  firstIdx = null;
  lock = false;
}

function win(): void {
  watch.pause();
  const l = level();
  const key = gridKey(l);
  const seconds = Math.round(watch.seconds);

  const store = save.get('memory-match');
  const prev = store.best[key];
  const isBest = !prev || moves < prev.moves || (moves === prev.moves && seconds < prev.time);
  if (isBest) {
    save.patch('memory-match', { best: { ...store.best, [key]: { moves, time: seconds } } });
  }

  audio.play('level.win');
  haptics.success();

  const last = l + 1 >= LEVELS.length;
  const actions = last
    ? [
        { label: 'Play again', onClick: () => { save.patch('memory-match', { level: 0 }); overlay.hide(); buildLevel(); }, autofocus: true },
      ]
    : [
        {
          label: 'Next level →',
          autofocus: true,
          onClick: () => {
            save.patch('memory-match', { level: l + 1 });
            overlay.hide();
            buildLevel();
          },
        },
        { label: 'Replay', kind: 'ghost' as const, onClick: () => { overlay.hide(); buildLevel(); } },
      ];

  overlay.show({
    title: last ? 'All grids cleared' : 'Level cleared',
    sub: isBest ? 'New personal best.' : `${gridKey(l)} grid`,
    tone: 'win',
    stats: [
      { value: l + 1, label: 'Level' },
      { value: moves, label: 'Moves' },
      { value: formatTime(seconds), label: 'Time' },
    ],
    actions,
  });

  updateHud();
}

function updateHud(): void {
  const l = level();
  const store = save.get('memory-match');
  const best = store.best[gridKey(l)];

  hud.set('level', l + 1);
  hud.set('moves', moves);
  hud.set('bestMoves', best ? best.moves : '—');
  hud.set('bestTime', best ? formatTime(best.time) : '—');
}

// The clock is driven off performance.now() deltas rather than a setInterval
// counter, because mobile browsers throttle background timers to ~1Hz and the
// old version therefore under-reported the time of any backgrounded game.
const ticker = createLoop(() => {
  hud.set('time', formatTime(watch.seconds));
});
ticker.start();

btnRestart.addEventListener('click', () => {
  audio.play('ui.tap');
  overlay.hide();
  buildLevel();
});

btnReset.addEventListener('click', () => {
  audio.play('ui.back');
  overlay.show({
    title: 'Reset progress?',
    sub: 'This clears your level and every best score for Memory Match.',
    tone: 'lose',
    actions: [
      {
        label: 'Reset',
        onClick: () => {
          save.resetGame('memory-match');
          overlay.hide();
          buildLevel();
        },
      },
      { label: 'Cancel', kind: 'ghost', autofocus: true, onClick: () => overlay.hide() },
    ],
  });
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') {
    if (overlay.visible) return;
    buildLevel();
  }
});

// Don't keep counting while the player is in another tab.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') watch.pause();
  else if (started && !overlay.visible) watch.start();
});

audio.installUnlockHandler();
save.load();
buildLevel();
