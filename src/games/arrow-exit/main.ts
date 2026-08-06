import '@styles/arcade.css';
import './arrow-exit.css';

import * as save from '@core/save';
import * as audio from '@core/audio';
import { Hud } from '@core/ui/hud';
import { Overlay } from '@core/ui/overlay';
import { Toast } from '@core/ui/toast';
import { isTouch } from '@core/device';
import type { PlayScene as PlaySceneType } from './scenes/PlayScene';

save.load();
audio.installUnlockHandler();
if (isTouch) document.body.classList.add('is-touch');

const stageEl = document.getElementById('stage') as HTMLDivElement;
const hudEl = document.getElementById('hud') as HTMLDivElement;

const hud = new Hud(hudEl);
hud.addChips([
  { key: 'level', label: 'Level', value: 1 },
  { key: 'left', label: 'Left', value: '—' },
]);
hud.addChips(
  [
    { key: 'hearts', label: 'Hearts', value: '♥♥♥' },
    { key: 'best', label: 'Best', value: 1 },
  ],
  'right',
);

const overlay = new Overlay(stageEl);
const toast = new Toast(stageEl);

function on(id: string, fn: () => void): void {
  document.getElementById(id)?.addEventListener('click', () => {
    audio.play('ui.tap');
    fn();
  });
}

async function boot(): Promise<void> {
  const [{ launch }, { PlayScene, SIZE }] = await Promise.all([
    import('@core/phaser/launch'),
    import('./scenes/PlayScene'),
  ]);

  const game = launch({
    parent: 'stage',
    design: { w: SIZE, h: SIZE },
    layout: 'fit',
    physics: false,
    scenes: [PlayScene],
  });

  game.registry.set('deps', { overlay, hud, toast });
  stageEl.classList.remove('is-loading');

  const scene = (): PlaySceneType | null =>
    game.scene.getScene('play') as PlaySceneType | null;

  on('btn-hint', () => scene()?.useHint());
  on('btn-undo', () => scene()?.undo());
  on('btn-restart', () => scene()?.restart());
  on('btn-daily', () => scene()?.startDaily());

  on('reset-btn', () => {
    overlay.show({
      title: 'Reset progress?',
      sub: 'Clears your level and best for Arrow Exit.',
      tone: 'lose',
      actions: [
        { label: 'Reset', onClick: () => scene()?.resetProgress() },
        { label: 'Cancel', kind: 'ghost', autofocus: true, onClick: () => overlay.hide() },
      ],
    });
  });
}

void boot();
