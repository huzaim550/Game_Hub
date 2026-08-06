import '@styles/arcade.css';
import './stick-archer.css';

import * as save from '@core/save';
import * as audio from '@core/audio';
import { Overlay } from '@core/ui/overlay';
import { Toast } from '@core/ui/toast';
import { isTouch } from '@core/device';
import { randomSeed } from '@core/rng';
import type { Difficulty } from './ai/bot';
import type { Transport } from './net/transport';

save.load();
audio.installUnlockHandler();
if (isTouch) document.body.classList.add('is-touch');

const stageEl = document.getElementById('stage') as HTMLDivElement;
const menuEl = document.getElementById('menu') as HTMLDivElement;
const statsEl = document.getElementById('stats') as HTMLDivElement;

const overlay = new Overlay(stageEl);
const toast = new Toast(stageEl);

type PhaserGame = import('phaser').Game;
let game: PhaserGame | null = null;

function renderStats(): void {
  const s = save.get('stick-archer');
  const played = s.wins + s.losses;
  statsEl.textContent = played === 0
    ? 'No duels yet.'
    : `${s.wins}W · ${s.losses}L${s.botBest ? ` · beat ${s.botBest} bot` : ''}`;
}

function showMenu(): void {
  menuEl.hidden = false;
  stageEl.hidden = true;
  overlay.hide();
  game?.destroy(true);
  game = null;
  renderStats();
}

async function startMatch(mode: 'bot' | 'local', difficulty: Difficulty = 'normal'): Promise<void> {
  const [{ LocalTransport }, { Bot }] = await Promise.all([
    import('./net/LocalTransport'),
    import('./ai/bot'),
  ]);

  const names: [string, string] =
    mode === 'bot' ? ['You', `Bot (${difficulty})`] : ['Player 1', 'Player 2'];

  await launchDuel(
    new LocalTransport({
      seed: randomSeed(),
      names,
      bot: mode === 'bot' ? new Bot(difficulty) : undefined,
    }),
  );
}

async function launchDuel(transport: Transport): Promise<void> {
  menuEl.hidden = true;
  stageEl.hidden = false;
  stageEl.classList.add('is-loading');

  const [{ launch }, { DuelScene, WORLD_W, WORLD_H }] = await Promise.all([
    import('@core/phaser/launch'),
    import('./scenes/DuelScene'),
  ]);

  game = launch({
    parent: 'stage',
    design: { w: WORLD_W, h: WORLD_H },
    layout: 'fit',
    physics: false,
    backgroundColor: 0x101725,
    scenes: [DuelScene],
  });

  game.registry.set('deps', { overlay, toast, transport, onExit: showMenu });
  stageEl.classList.remove('is-loading');
}

/* ---------------------------------------------------------------- online */

const statusEl = document.getElementById('online-status') as HTMLParagraphElement;
const shareEl = document.getElementById('room-share') as HTMLDivElement;
const codeEl = document.getElementById('room-code') as HTMLElement;
const joinInput = document.getElementById('join-code') as HTMLInputElement;

let hostedCode = '';

function shareUrlFor(code: string): string {
  return `${location.origin}${location.pathname}?room=${code}`;
}

async function startOnline(code?: string): Promise<void> {
  const { OnlineTransport } = await import('./net/OnlineTransport');
  const { normaliseCode } = await import('@shared/protocol');

  statusEl.textContent = code ? 'Joining…' : 'Creating room…';

  const transport = new OnlineTransport({
    name: save.settings().name || 'Player',
    code: code ? normaliseCode(code) : undefined,
    onRoomCode(roomCode) {
      hostedCode = roomCode;
      codeEl.textContent = roomCode;
      shareEl.hidden = false;
      statusEl.textContent = 'Waiting for an opponent to join…';
    },
    onStatus(text) {
      statusEl.textContent = text;
      if (text) toast.show(text, 2500);
    },
  });

  // The duel scene only appears once the match actually starts; until then the
  // player stays on the menu watching the room code.
  const stop = transport.on((e) => {
    if (e.t === 'match/start') {
      stop();
      void launchDuel(transport);
    } else if (e.t === 'error') {
      statusEl.textContent = e.message;
      toast.show(e.message, 3000);
    }
  });

  await transport.connect();
}

document.getElementById('host-room')?.addEventListener('click', () => void startOnline());
document.getElementById('join-room')?.addEventListener('click', () => {
  const code = joinInput.value.trim();
  if (code.length < 4) {
    statusEl.textContent = 'Enter the 4-character room code.';
    return;
  }
  void startOnline(code);
});

document.getElementById('share-room')?.addEventListener('click', async () => {
  if (!hostedCode) return;
  const url = shareUrlFor(hostedCode);
  // Relaying a 4-character code verbally is worse than it sounds; a link is
  // what people actually send each other.
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Stick Archer', text: 'Duel me', url });
    } else {
      await navigator.clipboard.writeText(url);
      toast.show('Link copied');
    }
  } catch {
    toast.show(url, 4000);
  }
});

// Auto-join from a shared link.
const roomParam = new URLSearchParams(location.search).get('room');
if (roomParam) {
  joinInput.value = roomParam.toUpperCase().slice(0, 4);
  void startOnline(roomParam);
}

document.getElementById('play-bot-easy')?.addEventListener('click', () => void startMatch('bot', 'easy'));
document.getElementById('play-bot-normal')?.addEventListener('click', () => void startMatch('bot', 'normal'));
document.getElementById('play-bot-hard')?.addEventListener('click', () => void startMatch('bot', 'hard'));
document.getElementById('play-local')?.addEventListener('click', () => void startMatch('local'));

document.getElementById('reset-btn')?.addEventListener('click', () => {
  audio.play('ui.back');
  save.resetGame('stick-archer');
  renderStats();
});

renderStats();
