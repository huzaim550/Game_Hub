# ▶ Arrow Arcade

A small collection of fast, mobile-first browser games. Built with Vite, TypeScript
and Phaser 4, deployed to Railway as a single Node service.

## Quick start

```bash
npm install
npm run dev          # Vite on :5173, API/WebSocket server on :3000
```

Open http://localhost:5173.

```bash
npm run build        # client (dist/) + server (dist-server/)
npm start            # serve the production build on $PORT (default 3000)
npm run typecheck    # both tsconfigs
npm test             # Vitest — pure logic
npm run test:e2e     # Playwright — page smoke tests, desktop + mobile
```

## Games

| Game | Status | How it plays |
|------|--------|--------------|
| **Arrow Escape** | Phaser | Real-time maze. Dodge the patrolling blocks, grab every coin, reach the exit across 10 levels. WASD/arrows or the on-screen thumbstick; **R** restarts. Per-level best times, level select, and a ghost of your fastest run. |
| **Arrow Exit** | Canvas (Phaser port pending) | Turn-based logic puzzle. Tap an arrow to slide it off the board, but only if its path to the edge is clear. A blocked tap costs a heart. Levels are procedurally generated and always solvable. |
| **Memory Match** | DOM | Flip cards to find matching pairs against a move and time counter. Grids grow each level. |
| **Stick Archer** | Planned | Turn-based archery duel. Local 2-player and vs-bot first, online room codes after. |
| **Stack Tower** | Planned | One-tap timing stacker. |
| **Neon Runner** | Planned | One-tap endless runner. |

## Architecture

**Multi-page app, not an SPA.** Each page is its own Vite entry, so the hub has no
import path to the game engine and structurally cannot load it. Navigating away
from a game hard-destroys its WebGL context rather than relying on cleanup code.

```
index.html                  hub
games/<game>/index.html     one entry per game
src/
  catalog.ts                single source of truth for the game list
  core/                     framework-agnostic shared modules
    save/                   one versioned store + v1 migration
    audio/                  synthesized SFX (WebAudio) — no audio files
    ui/                     overlay, HUD, toast, touch controls
    phaser/                 BaseScene, launch, scale, palette, texture baking
  games/<game>/
    logic/                  pure, unit-tested — no rendering imports
    scenes/                 Phaser scenes
  styles/                   tokens.css + base.css + components.css
shared/                     imported by BOTH client and server (sim, protocol)
server/                     Fastify: serves dist/, upgrades /ws, /healthz
```

### Things worth knowing

- **Zero binary assets.** Every sprite is drawn with Graphics and baked into a
  texture at boot; every sound is synthesized. Nothing to download or decode.
- **Design tokens live in exactly one file** (`src/styles/tokens.css`). Each game
  page used to carry its own inline copy, and because the pages disagreed about
  load order, buttons and overlays genuinely rendered differently per page.
- **Game logic is pure and separate from rendering.** `src/games/*/logic/` imports
  nothing from Phaser or the DOM, which is what makes it testable.
- **Simulation runs on a fixed 1/120 s timestep** (`BaseScene`). The old loop fed a
  variable delta straight into movement, so the game literally played differently
  at 30, 60 and 120 Hz.
- **`moveAxis` resolves at the destination, not swept.** Safe only because a step
  is ~1.8 px against a 40 px tile. Raising `SPEED` past ~4800 px/s would let the
  player tunnel through walls; there is a test pinning that margin.

### Save data

One key, `arcade.v2`. On first load it migrates the three v1 keys
(`arcade.escape`, `arcade.exit`, `arcade.memory`) into it. **The legacy keys are
read but never deleted** — they are the rollback path, and they total under 300
bytes. `src/core/save/migrations.ts` is pure and covered by unit tests plus an
end-to-end Playwright check.

## Deployment (Railway)

One service serves the static build *and* the multiplayer WebSocket, so there is
nothing to keep in sync between two deploys.

- Build: `npm run build` · Start: `npm start` · Healthcheck: `/healthz`
- The server binds `0.0.0.0` and honours `PORT`. Binding to localhost is the
  classic Railway failure and surfaces only as a healthcheck timeout.
- Old `/games/*.html` URLs 301 to their new locations.

> **Never put `npm ci` in `buildCommand`.** Nixpacks already installs
> dependencies — devDependencies included — in an earlier layer, and Railway
> mounts a build cache at `/app/node_modules/.cache`. `npm ci` wipes
> `node_modules` before installing, hits that mount point, and fails the deploy
> with `EBUSY: resource busy or locked, rmdir '/app/node_modules/.cache'`.
> `buildCommand` should only build.

> **`numReplicas` must stay at 1.** Multiplayer rooms live in process memory, so a
> second replica means two players can land on different instances and never find
> each other. Scaling out needs sticky routing by room code or a shared room
> registry first.

Also disable app sleeping if multiplayer matters — a sleeping container drops
open WebSocket connections mid-match.

## Testing

- **Vitest** covers pure logic only: the save migration, level geometry, the
  collision fix, and (later) the puzzle generator and archery simulation.
- **Playwright** runs a smoke pass per page on desktop and mobile viewports:
  loads, renders, zero console errors. It also weighs the hub's JS payload —
  an earlier filename-based check passed while the hub was in fact shipping the
  entire 358 kB engine, so the assertion is on bytes.
- Gameplay itself is deliberately not driven from Playwright; the pure-logic
  suites tell you far more per second spent.
