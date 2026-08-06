export const SAVE_KEY = 'arcade.v2';

/** Legacy keys from the pre-build site. Read once, then left alone forever. */
export const LEGACY_KEYS = {
  escape: 'arcade.escape',
  exit: 'arcade.exit',
  memory: 'arcade.memory',
} as const;

export type GameId =
  | 'arrow-escape'
  | 'arrow-exit'
  | 'memory-match'
  | 'stick-archer'
  | 'stack-tower'
  | 'neon-runner';

export interface EscapeSave {
  level: number;
  unlocked: number;
  totalDeaths: number;
  best: number | null;
  /**
   * Per-level personal bests, keyed by level index. Did not exist in v1.
   * `ghost` is the best run's path sampled at 20 Hz as a flat [x,y,x,y,…] list
   * — about 2 KB per level, which is worth it for a replayable pace reference.
   */
  levelBest: Record<number, { time: number; deaths: number; ghost?: number[] }>;
}

export interface ExitSave {
  level: number;
  hearts: number;
  best: number;
  /** Seed of the level currently in progress, so resume is faithful. */
  seed: number | null;
  daily: { date: string; solved: boolean; moves: number } | null;
}

export interface MemorySave {
  level: number;
  /** Keyed "RxC" (e.g. "4x4"), exactly as v1 wrote it. */
  best: Record<string, { moves: number; time: number }>;
}

export interface ArcherSave {
  wins: number;
  losses: number;
  botBest: 'easy' | 'normal' | 'hard' | null;
  name: string;
}

export interface TowerSave {
  best: number;
  bestPerfects: number;
  games: number;
}

export interface RunnerSave {
  best: number;
  bestCoins: number;
  games: number;
}

export interface GameSaves {
  'arrow-escape': EscapeSave;
  'arrow-exit': ExitSave;
  'memory-match': MemorySave;
  'stick-archer': ArcherSave;
  'stack-tower': TowerSave;
  'neon-runner': RunnerSave;
}

export interface Settings {
  sound: boolean;
  haptics: boolean;
  motion: 'auto' | 'reduced';
  quality: 'auto' | 'low' | 'high';
  name: string;
}

export interface SaveV2 {
  version: 2;
  /** Which schema version we migrated from, or null for a genuinely fresh save. */
  migratedFrom: number | null;
  settings: Settings;
  games: GameSaves;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  haptics: true,
  motion: 'auto',
  quality: 'auto',
  name: 'Player',
};

export const DEFAULT_GAMES: GameSaves = {
  'arrow-escape': { level: 0, unlocked: 0, totalDeaths: 0, best: null, levelBest: {} },
  'arrow-exit': { level: 1, hearts: 3, best: 1, seed: null, daily: null },
  'memory-match': { level: 0, best: {} },
  'stick-archer': { wins: 0, losses: 0, botBest: null, name: 'Player' },
  'stack-tower': { best: 0, bestPerfects: 0, games: 0 },
  'neon-runner': { best: 0, bestCoins: 0, games: 0 },
};

export function defaultSave(): SaveV2 {
  return {
    version: 2,
    migratedFrom: null,
    settings: { ...DEFAULT_SETTINGS },
    games: structuredClone(DEFAULT_GAMES),
  };
}
