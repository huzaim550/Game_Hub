import '@styles/arcade.css';
import './neon-runner.css';

import * as save from '@core/save';
import * as audio from '@core/audio';
import { Hud } from '@core/ui/hud';
import { Overlay } from '@core/ui/overlay';
import { isTouch } from '@core/device';
import type { PlayScene as PlaySceneType } from './scenes/PlayScene';

save.load();
audio.installUnlockHandler();
if (isTouch) document.body.classList.add('is-touch');

const stageEl = document.getElementById('stage') as HTMLDivElement;
const hudEl = document.getElementById('hud') as HTMLDivElement;

const hud = new Hud(hudEl);
hud.addChips([
  { key: 'dist', label: 'Distance', value: '0 m' },
  { key: 'coins', label: 'Coins', value: 0 },
]);
hud.addChips([{ key: 'best', label: 'Best', value: '0 m' }], 'right');

const overlay = new Overlay(stageEl);

async function boot(): Promise<void> {
  const [{ launch }, { PlayScene, WORLD_W, WORLD_H }] = await Promise.all([
    import('@core/phaser/launch'),
    import('./scenes/PlayScene'),
  ]);

  const game = launch({
    parent: 'stage',
    design: { w: WORLD_W, h: WORLD_H },
    layout: 'fit',
    physics: 'arcade',
    backgroundColor: 0x0d1117,
    scenes: [PlayScene],
  });

  game.registry.set('deps', { overlay, hud });
  stageEl.classList.remove('is-loading');

  document.getElementById('reset-btn')?.addEventListener('click', () => {
    audio.play('ui.back');
    overlay.show({
      title: 'Reset progress?',
      sub: 'Clears your best distance and coins for Neon Runner.',
      tone: 'lose',
      actions: [
        {
          label: 'Reset',
          onClick: () => (game.scene.getScene('play') as PlaySceneType | null)?.resetProgress(),
        },
        { label: 'Cancel', kind: 'ghost', autofocus: true, onClick: () => overlay.hide() },
      ],
    });
  });
}

void boot();
