export interface Vec2 {
  x: number;
  y: number;
}

/** Quantised: angle in tenths of a degree (0..900), power as a percent (0..100). */
export interface ShotInput {
  angle: number;
  power: number;
}

export type Seat = 0 | 1;

export type HitZone = 'head' | 'torso' | 'arm' | 'leg';

export interface ArcherState {
  x: number;
  y: number;
  hp: number;
  /** +1 faces right, -1 faces left. */
  facing: 1 | -1;
}

export interface Obstacle {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MatchConfig {
  distance: number;
  groundY: number;
  gravity: number;
  windMax: number;
  hpMax: number;
  turnMs: number;
  obstacles: Obstacle[];
}

export type EndReason = 'defeat' | 'forfeit' | 'disconnect' | 'timeout' | 'server_restart';

export interface MatchState {
  config: MatchConfig;
  seed: number;
  /** Turn index, starting at 0. */
  turn: number;
  active: Seat;
  archers: [ArcherState, ArcherState];
  /** Horizontal acceleration applied to arrows this turn. Derived from seed+turn. */
  wind: number;
  over: null | { winner: Seat | null; reason: EndReason };
}

export interface Hit {
  target: Seat;
  zone: HitZone;
  damage: number;
  speed: number;
}

export interface ShotResult {
  /** Sampled trajectory for replay; every 4th step to keep it small. */
  path: Vec2[];
  impact: Vec2;
  steps: number;
  hit: Hit | null;
}
