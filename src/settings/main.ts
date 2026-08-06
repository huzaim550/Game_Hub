import '@styles/arcade.css';
import './settings.css';

import * as save from '@core/save';
import * as audio from '@core/audio';
import * as haptics from '@core/haptics';
import { CATALOG } from '../catalog';
import type { GameId } from '@core/save/schema';

save.load();
audio.installUnlockHandler();

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const soundEl = $<HTMLInputElement>('set-sound');
const hapticsEl = $<HTMLInputElement>('set-haptics');
const motionEl = $<HTMLInputElement>('set-motion');
const qualityEl = $<HTMLSelectElement>('set-quality');
const nameEl = $<HTMLInputElement>('set-name');
const listEl = $<HTMLDivElement>('progress-list');

function hydrate(): void {
  const s = save.settings();
  soundEl.checked = s.sound;
  hapticsEl.checked = s.haptics;
  motionEl.checked = s.motion === 'reduced';
  qualityEl.value = s.quality;
  nameEl.value = s.name;
}

soundEl.addEventListener('change', () => {
  save.patchSettings({ sound: soundEl.checked });
  audio.setMuted(!soundEl.checked);
  if (soundEl.checked) audio.play('ui.tap');
});

hapticsEl.addEventListener('change', () => {
  save.patchSettings({ haptics: hapticsEl.checked });
  if (hapticsEl.checked) haptics.tap();
});

motionEl.addEventListener('change', () => {
  save.patchSettings({ motion: motionEl.checked ? 'reduced' : 'auto' });
});

qualityEl.addEventListener('change', () => {
  const value = qualityEl.value;
  if (value === 'auto' || value === 'low' || value === 'high') {
    save.patchSettings({ quality: value });
  }
});

nameEl.addEventListener('change', () => {
  save.patchSettings({ name: nameEl.value.trim().slice(0, 16) || 'Player' });
  hydrate();
});

/** One line per game describing what is actually stored, plus a reset. */
function summary(id: GameId): string {
  switch (id) {
    case 'arrow-escape': {
      const s = save.get('arrow-escape');
      return s.totalDeaths === 0 && s.level === 0
        ? 'Not started'
        : `Level ${s.level + 1} · ${s.totalDeaths} deaths`;
    }
    case 'arrow-exit': {
      const s = save.get('arrow-exit');
      return s.best <= 1 ? 'Not started' : `Best level ${s.best}`;
    }
    case 'memory-match': {
      const s = save.get('memory-match');
      const grids = Object.keys(s.best).length;
      return grids === 0 ? 'Not started' : `Level ${s.level + 1} · ${grids} grids beaten`;
    }
    case 'stack-tower': {
      const s = save.get('stack-tower');
      return s.games === 0 ? 'Not started' : `Best ${s.best} blocks · ${s.games} runs`;
    }
    case 'neon-runner': {
      const s = save.get('neon-runner');
      return s.games === 0 ? 'Not started' : `Best ${s.best} m · ${s.games} runs`;
    }
    case 'stick-archer': {
      const s = save.get('stick-archer');
      return s.wins + s.losses === 0 ? 'Not started' : `${s.wins}W · ${s.losses}L`;
    }
  }
}

function renderProgress(): void {
  listEl.replaceChildren();

  for (const meta of CATALOG) {
    const row = document.createElement('div');
    row.className = 'game-row';

    const info = document.createElement('div');
    info.className = 'meta';
    const title = document.createElement('strong');
    title.textContent = meta.title;
    const sub = document.createElement('small');
    sub.textContent = summary(meta.id);
    info.append(title, sub);

    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost';
    btn.textContent = 'Reset';
    btn.addEventListener('click', () => {
      save.resetGame(meta.id);
      audio.play('ui.back');
      renderProgress();
    });

    row.append(info, btn);
    listEl.append(row);
  }
}

$('reset-all').addEventListener('click', () => {
  // Destructive and irreversible, so it asks — and says exactly what goes.
  const ok = confirm(
    'Reset everything?\n\nThis clears every level, best score and setting on this device. It cannot be undone.',
  );
  if (!ok) return;
  save.resetAll();
  hydrate();
  renderProgress();
});

hydrate();
renderProgress();
