import '@styles/arcade.css';
import './hub.css';

import { CATALOG, type GameMeta } from '../catalog';
import * as save from '@core/save';
import { saveData } from '@core/device';

/**
 * The hub deliberately imports nothing from the Phaser layer. In an MPA that is
 * structural rather than a convention: this document simply has no path to the
 * engine, so it cannot regress into loading it.
 */

/** A one-line personal best for a card, or '' if the player hasn't started. */
function bestLine(meta: GameMeta): string {
  switch (meta.id) {
    case 'arrow-escape': {
      const s = save.get('arrow-escape');
      if (s.level === 0 && s.totalDeaths === 0) return '';
      return `Level ${s.level + 1}${s.best === null ? '' : ` · best ${s.best} deaths`}`;
    }
    case 'arrow-exit': {
      const s = save.get('arrow-exit');
      return s.best > 1 ? `Best level ${s.best}` : '';
    }
    case 'memory-match': {
      const s = save.get('memory-match');
      const solved = Object.keys(s.best).length;
      return solved > 0 ? `Level ${s.level + 1} · ${solved} grids beaten` : '';
    }
    case 'stack-tower': {
      const s = save.get('stack-tower');
      return s.best > 0 ? `Best ${s.best} blocks` : '';
    }
    case 'neon-runner': {
      const s = save.get('neon-runner');
      return s.best > 0 ? `Best ${s.best} m` : '';
    }
    case 'stick-archer': {
      const s = save.get('stick-archer');
      return s.wins + s.losses > 0 ? `${s.wins}W · ${s.losses}L` : '';
    }
  }
}

function cardFor(meta: GameMeta): HTMLElement {
  const card = document.createElement('article');
  card.className = `card rise${meta.status === 'soon' ? ' is-soon' : ''}`;
  card.style.setProperty('--accent', `var(--${meta.accent})`);

  const best = bestLine(meta);

  card.innerHTML = `
    <div class="card-icon" aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">${meta.icon}</svg>
    </div>
    <h2 class="card-title">${meta.title}</h2>
    <div class="card-tags">${meta.tags.map((t) => `<span class="tag">${t}</span>`).join('')}</div>
    <p class="card-desc">${meta.blurb}</p>
    <div class="card-best">${best}</div>
  `;

  const link = document.createElement('a');
  link.className = 'btn btn-primary';
  if (meta.status === 'soon') {
    link.setAttribute('aria-disabled', 'true');
    link.textContent = 'Coming soon';
  } else {
    link.href = meta.href;
    link.textContent = 'Play →';
    link.setAttribute('aria-label', `Play ${meta.title}`);
    attachPrefetch(card, meta.href);
  }
  card.append(link);

  return card;
}

/**
 * Warm the next page on hover/touch so tapping Play feels instant.
 * Skipped entirely when the user has asked to conserve data.
 */
function attachPrefetch(card: HTMLElement, href: string): void {
  if (saveData()) return;
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.as = 'document';
    link.href = href;
    document.head.append(link);
  };
  card.addEventListener('pointerenter', go, { once: true });
  card.addEventListener('touchstart', go, { once: true, passive: true });
}

function render(): void {
  const grid = document.getElementById('game-grid');
  if (!grid) return;
  grid.replaceChildren(...CATALOG.map(cardFor));
}

// Reading the save also runs the v1 migration on first visit, so landing on the
// hub is enough to carry old progress forward.
save.load();
render();
