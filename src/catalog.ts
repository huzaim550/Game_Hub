import type { GameId } from './core/save/schema.ts';

export type Tag = 'solo' | '2p' | 'online' | 'endless' | 'puzzle';
export type Accent = 'escape' | 'exit' | 'memory' | 'archer' | 'tower' | 'runner';

export interface GameMeta {
  id: GameId;
  title: string;
  /** Short label for the nav bar. */
  navLabel: string;
  blurb: string;
  href: string;
  accent: Accent;
  /** Inline SVG body (no <svg> wrapper) drawn on a 32x32 viewBox. */
  icon: string;
  tags: Tag[];
  status: 'live' | 'soon';
}

/**
 * The single source of truth for the game list.
 *
 * The nav bar, the hub cards, and each page's <title> are all generated from
 * this at build time. Previously the nav was hand-copied into every page, so
 * adding a game meant editing six files and getting aria-current right in each.
 */
export const CATALOG: readonly GameMeta[] = [
  {
    id: 'arrow-escape',
    title: 'Arrow Escape',
    navLabel: 'Escape',
    blurb: 'Dodge the blocks, grab the coins, reach the exit.',
    href: '/games/arrow-escape/',
    accent: 'escape',
    icon: `<rect x="12" y="12" width="8" height="8" rx="2.5" fill="currentColor"/>
      <rect x="2" y="3" width="6" height="6" rx="1.6" fill="currentColor" opacity=".28"/>
      <rect x="24" y="6" width="6" height="6" rx="1.6" fill="currentColor" opacity=".28"/>
      <rect x="3" y="23" width="6" height="6" rx="1.6" fill="currentColor" opacity=".28"/>
      <circle cx="27" cy="26" r="3" fill="currentColor" opacity=".5"/>`,
    tags: ['solo'],
    status: 'live',
  },
  {
    id: 'arrow-exit',
    title: 'Arrow Exit',
    navLabel: 'Exit',
    blurb: 'Slide every arrow out — clear its path first.',
    href: '/games/arrow-exit/',
    accent: 'exit',
    icon: `<path d="M5 16h18" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M18 9l7 7-7 7" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    tags: ['solo', 'puzzle'],
    status: 'live',
  },
  {
    id: 'memory-match',
    title: 'Memory Match',
    navLabel: 'Memory',
    blurb: 'Flip cards, find the pairs, beat your best.',
    href: '/games/memory-match/',
    accent: 'memory',
    icon: `<rect x="4" y="7" width="13" height="18" rx="2.5" fill="currentColor" opacity=".3" transform="rotate(-8 10.5 16)"/>
      <rect x="15" y="7" width="13" height="18" rx="2.5" fill="currentColor" transform="rotate(8 21.5 16)"/>`,
    tags: ['solo', 'puzzle'],
    status: 'live',
  },
  {
    id: 'stick-archer',
    title: 'Stick Archer',
    navLabel: 'Archer',
    blurb: 'Duel with bow and arrow. Play a friend or the bot.',
    href: '/games/stick-archer/',
    accent: 'archer',
    icon: `<circle cx="11" cy="7" r="3.2" fill="currentColor"/>
      <path d="M11 11v8m0 0l-4 7m4-7l4 7m-8-11h8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M24 6a13 13 0 0 1 0 20" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".55"/>`,
    tags: ['2p'],
    status: 'live',
  },
  {
    id: 'stack-tower',
    title: 'Stack Tower',
    navLabel: 'Tower',
    blurb: 'Time the tap. Stack it high. Do not clip the edge.',
    href: '/games/stack-tower/',
    accent: 'tower',
    icon: `<rect x="6" y="22" width="20" height="6" rx="1.6" fill="currentColor"/>
      <rect x="8" y="15" width="16" height="6" rx="1.6" fill="currentColor" opacity=".65"/>
      <rect x="11" y="8" width="13" height="6" rx="1.6" fill="currentColor" opacity=".4"/>`,
    tags: ['solo', 'endless'],
    status: 'live',
  },
  {
    id: 'neon-runner',
    title: 'Neon Runner',
    navLabel: 'Runner',
    blurb: 'One tap. Keep running. Do not stop.',
    href: '/games/neon-runner/',
    accent: 'runner',
    icon: `<circle cx="19" cy="7" r="3" fill="currentColor"/>
      <path d="M19 11l-4 6 4 4-1 7m1-11l5 3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M3 12h7M2 18h6M4 24h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".45"/>`,
    tags: ['solo', 'endless'],
    status: 'live',
  },
];

export const LIVE_GAMES = CATALOG.filter((g) => g.status === 'live');

export function byId(id: GameId): GameMeta {
  const found = CATALOG.find((g) => g.id === id);
  if (!found) throw new Error(`Unknown game id: ${id}`);
  return found;
}

/** Rendered at build time into every page. */
export function navHTML(activeId?: GameId): string {
  const links = LIVE_GAMES.map((g) => {
    const current = g.id === activeId ? ' aria-current="page"' : '';
    return `      <a href="${g.href}"${current}>${g.navLabel}</a>`;
  }).join('\n');

  const homeCurrent = activeId === undefined ? ' aria-current="page"' : '';
  return `<nav class="nav">
  <a class="nav-brand" href="/">▶ ARROW ARCADE</a>
  <div class="nav-links">
      <a href="/"${homeCurrent}>Home</a>
${links}
      <a href="/settings/" aria-label="Settings">⚙</a>
  </div>
</nav>`;
}
