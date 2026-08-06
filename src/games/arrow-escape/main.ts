import '@styles/arcade.css';
import './arrow-escape.css';

import * as save from '@core/save';
import * as audio from '@core/audio';
import { Hud } from '@core/ui/hud';
import { Overlay } from '@core/ui/overlay';
import { isTouch } from '@core/device';
import { mountStick, emptyDir } from '@core/ui/touch';
import { WORLD_W, WORLD_H } from './logic/constants';
// Type-only: erased at build time, so this does not drag Phaser into the
// eager chunk that the page shell loads.
import type { PlayScene as PlaySceneType } from './scenes/PlayScene';

/**
 * Entry point.
 *
 * The DOM shell — nav, HUD, stage skeleton — is built here from a small chunk,
 * and only then is the engine dynamically imported. That keeps the largest
 * contentful paint tied to the shell rather than to a 200 kB download, which is
 * the single biggest thing you can do for a game page on a slow connection.
 */

save.load();
audio.installUnlockHandler();

if (isTouch) document.body.classList.add('is-touch');

const stageEl = document.getElementById('stage') as HTMLDivElement;
const hudEl = document.getElementById('hud') as HTMLDivElement;
const touchZone = document.getElementById('touch-zone') as HTMLDivElement;
const resetBtn = document.getElementById('reset-btn') as HTMLButtonElement;

const hud = new Hud(hudEl);
hud.addChips([
  { key: 'level', label: 'Level', value: '1/10' },
  { key: 'name', label: 'Stage', value: '—' },
]);
hud.addChips(
  [
    { key: 'coins', label: 'Coins', value: '0/0' },
    { key: 'deaths', label: 'Deaths', value: 0 },
  ],
  'right',
);

const overlay = new Overlay(stageEl);
const touch = emptyDir();

// Virtual thumbstick under the board. Analog magnitude feeds straight into the
// movement code, which already took floats.
const base = document.createElement('div');
base.className = 'stick-base';
const knob = document.createElement('div');
knob.className = 'stick-knob';
touchZone.append(base, knob);

let stickOrigin = { x: 0, y: 0 };
touchZone.addEventListener('pointerdown', (e) => {
  const r = touchZone.getBoundingClientRect();
  stickOrigin = { x: e.clientX - r.left, y: e.clientY - r.top };
  base.style.left = knob.style.left = `${stickOrigin.x}px`;
  base.style.top = knob.style.top = `${stickOrigin.y}px`;
  base.style.display = knob.style.display = 'block';
  touchZone.classList.add('active');
});

mountStick(touchZone, touch, {
  radius: 52,
  onMove(dx, dy, mag) {
    knob.style.left = `${stickOrigin.x + dx}px`;
    knob.style.top = `${stickOrigin.y + dy}px`;
    if (mag === 0 && !touch.left && !touch.right && !touch.up && !touch.down) {
      base.style.display = knob.style.display = 'none';
      touchZone.classList.remove('active');
    }
  },
});

async function boot(): Promise<void> {
  const [{ launch }, { BootScene }, { PlayScene }] = await Promise.all([
    import('@core/phaser/launch'),
    import('./scenes/BootScene'),
    import('./scenes/PlayScene'),
  ]);

  const game = launch({
    parent: 'stage',
    design: { w: WORLD_W, h: WORLD_H },
    layout: 'fit',
    physics: false,
    scenes: [BootScene, PlayScene],
  });

  // Set synchronously, before Phaser's first game step runs BootScene.create,
  // so PlayScene is guaranteed to find these when it starts.
  game.registry.set('deps', { overlay, hud, touch });

  stageEl.classList.remove('is-loading');

  resetBtn.addEventListener('click', () => {
    audio.play('ui.back');
    overlay.show({
      title: 'Reset progress?',
      sub: 'Clears your level, unlocks and every best time for Arrow Escape.',
      tone: 'lose',
      actions: [
        {
          label: 'Reset',
          onClick: () => {
            (game.scene.getScene('play') as PlaySceneType | null)?.resetProgress();
          },
        },
        { label: 'Cancel', kind: 'ghost', autofocus: true, onClick: () => overlay.hide() },
      ],
    });
  });
}

void boot();
