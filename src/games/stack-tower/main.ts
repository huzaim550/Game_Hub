import '@styles/arcade.css';
import './stack-tower.css';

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
  { key: 'height', label: 'Blocks', value: 0 },
  { key: 'streak', label: 'Streak', value: 0 },
]);
hud.addChips([{ key: 'best', label: 'Best', value: 0 }], 'right');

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
    physics: false,
    scenes: [PlayScene],
  });

  game.registry.set('deps', { overlay, hud });
  (window as unknown as { __game: unknown }).__game = game;
  stageEl.classList.remove('is-loading');

  document.getElementById('reset-btn')?.addEventListener('click', () => {
    audio.play('ui.back');
    overlay.show({
      title: 'Reset progress?',
      sub: 'Clears your best height and streak for Stack Tower.',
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
