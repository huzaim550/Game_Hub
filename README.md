# ▶ Arrow Arcade

Six small browser games. Fast, mobile-first, no install, no sign-up.
Vite + TypeScript + Phaser 4, deployed to Railway as a single Node service that
serves the site *and* hosts multiplayer.

## Quick start

```bash
npm install
npm run dev          # Vite on :5173, game server on :3000
```

Open http://localhost:5173.

```bash
npm run build        # client (dist/) + server (dist-server/)
npm start            # serve the production build on $PORT (default 3000)
npm run typecheck    # both tsconfigs
npm test             # Vitest — pure logic + multiplayer integration
npm run test:e2e     # Playwright — every page, desktop + mobile
npm run test:all     # both
```

## Games

| Game | How it plays |
|------|--------------|
| **Arrow Escape** | Real-time maze across 10 levels. Dodge patrolling blocks, grab every coin, reach the exit. Level select, per-level best times, and a ghost replay of your fastest run. WASD/arrows or the on-screen thumbstick. |
| **Arrow Exit** | Turn-based puzzle. Slide each arrow off the board — but only when its path to the edge is clear. Procedurally generated and **always solvable**. Undo, hints, and a daily puzzle everyone shares. |
| **Memory Match** | Flip cards, find the pairs, beat your move and time record. Grids grow each level. |
| **Stick Archer** | Turn-based archery duel. Drag to draw, read the wind. Play the bot at three difficulties, pass one phone between two players, or play a friend online by room code. |
| **Stack Tower** | One-tap timing stacker. Perfect drops grow the block back and ramp the pitch. |
| **Neon Runner** | One-tap endless runner with coyote time, jump buffering, variable jump height and an air dash. |

## Architecture

**Multi-page app, not an SPA.** Each page is its own Vite entry, so the hub has
no import path to the game engine and *structurally cannot* load it. Navigating
away from a game hard-destroys its WebGL context rather than relying on cleanup.

```
index.html                  hub
games/<game>/index.html     one entry per game
settings/index.html         settings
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
shared/                     imported by BOTH client and server
  sim/                      the archery simulation
  protocol.ts               the wire protocol
server/
  index.ts                  Fastify: serves dist/, upgrades /ws, /healthz
  ws/                       rooms, gateway, match driver
public/                     manifest, icon, service worker
```

### Things worth knowing

- **Zero binary assets.** Every sprite is drawn with Graphics and baked into a
  texture at boot; every sound is synthesized. Nothing to download or decode.
- **Design tokens live in exactly one file** (`src/styles/tokens.css`). Each game
  page used to carry its own inline copy, and because the pages disagreed about
  load order, buttons and overlays genuinely rendered differently per page.
- **Game logic is pure and separate from rendering.** `src/games/*/logic/` and
  `shared/sim/` import nothing from Phaser or the DOM, which is what makes them
  testable — and what lets the server run the exact same simulation.
- **Simulation runs on a fixed 1/120 s timestep** (`BaseScene`). The old loop fed
  a variable delta straight into movement, so the game literally played
  differently at 30, 60 and 120 Hz.
- **`moveAxis` resolves at the destination, not swept.** Safe only because a step
  is ~1.8 px against a 40 px tile. Raising `SPEED` past ~4800 px/s would let the
  player tunnel through walls; there is a test pinning that margin.
- **Chunks are reachability, not folders.** An early `manualChunks` rule grouped
  all of `src/core/` together, which dragged Phaser into the hub because
  `core/phaser/launch.ts` lived there. Only the engine is chunked manually now.
- **`[hidden]` is forced to `display: none`** in `base.css`. The UA rule is
  low-specificity, so any `#id { display: flex }` silently defeats it.

### Multiplayer

Turn-based, so the wire carries almost nothing: a quantised
`{ angle, power }` per turn (~40 bytes, one message every ~8 seconds). Wind is
*derived* from `(seed, turn)` on both sides rather than transmitted.

**The server is authoritative.** It runs the simulation and broadcasts the
result; clients replay the same shot locally only to animate the arrow, then
snap to the authoritative impact. This is not paranoia — `Math.sin`/`cos` are
not specified to be bit-identical across JS engines, and over ~1200 integration
steps that can compound into two clients disagreeing about whether a shot hit.
It also means a client cannot claim a hit it did not earn.

Everything online-specific lives behind the `Transport` interface
(`src/games/stick-archer/net/`). `DuelScene` was not modified when online play
was added — hot-seat, bot and online are three implementations of one seam.

Other details: 4-character room codes from a confusable-free alphabet (no
I/1/L, no O/0), shareable join links, a 45-second reconnect grace with a rejoin
token, a per-turn state hash that triggers a resync rather than silent drift,
turn timeouts that **skip** rather than auto-fire, and a `SIGTERM` broadcast so
redeploys don't hang live matches.

### Save data

One key, `arcade.v2`. On first load it migrates the three v1 keys
(`arcade.escape`, `arcade.exit`, `arcade.memory`) into it. **The legacy keys are
read but never deleted** — they are the rollback path, and they total under 300
bytes. `src/core/save/migrations.ts` is pure and covered by unit tests plus an
end-to-end browser check.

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

> **`numReplicas` must stay at 1.** Multiplayer rooms live in process memory, so
> a second replica means two players can land on different instances and never
> find each other. Scaling out needs sticky routing by room code or a shared
> room registry first.

Also disable app sleeping if multiplayer matters — a sleeping container drops
open WebSocket connections mid-match.

Node **20.11+** is required (`vite.config.ts` uses `import.meta.dirname`).

## Testing

- **Vitest** covers pure logic and the multiplayer server: the save migration,
  level geometry, the collision fix, the always-solvable puzzle generator, the
  archery simulation, the wire protocol, and a real two-socket match.
- **Playwright** runs every page on desktop *and* mobile viewports: loads,
  renders, zero console errors — plus real gameplay per game and a two-browser
  online match. It also weighs the hub's JS payload, because an earlier
  filename-based check passed while the hub was in fact shipping the entire
  358 kB engine.

## Performance

| Surface | Gzipped |
|---|---|
| Hub JS | ~4 kB, and **no engine** |
| Game page shell | ~8 kB, painted before the engine loads |
| Phaser chunk | ~358 kB, loaded once and shared across all six games |
| Images / fonts / audio files | **0 bytes** |
