# ▶ Arrow Arcade

Three tiny browser games in one clean, light-minimal arcade. No build step, no
dependencies, no server — every page is self-contained HTML/CSS/JS that runs straight
from the filesystem.

## Play

Open **`index.html`** in any modern browser (double-click it, or `file://…/index.html`).
From the hub, use the top nav bar to jump between games.

## Games

| Game | Page | How it plays |
|------|------|--------------|
| **Arrow Escape** | `games/arrow-escape.html` | Real-time maze. Dodge the patrolling blocks, grab every coin, reach the exit across 5 levels. Move with **arrow keys / WASD** or the on-screen D-pad; **R** restarts the level. |
| **Arrow Exit** | `games/arrow-exit.html` | Turn-based logic puzzle. **Click an arrow** to slide it off the board — but only if its straight path to the edge is clear. A blocked tap costs a heart. Levels are procedurally generated and always solvable. **H** hint · **R** restart. |
| **Memory Match** | `games/memory-match.html` | Flip cards to find matching pairs against a move + time counter. Grids grow each level. **R** restarts. |

## Features

- **Unified design system** — one shared stylesheet (`assets/arcade.css`) drives a
  consistent light-minimal look, nav bar, buttons, and level-complete overlays across
  every page.
- **Level-complete screens** with a real **Next Level** button (no auto-advance).
- **Progress persistence** — each game saves to `localStorage` and resumes at your saved
  level after a full page reload. Each game has a **Reset progress** control.
- **Mobile-friendly** — pointer/touch input throughout, plus an on-screen D-pad for Arrow
  Escape; boards scale responsively.

## Structure

```
index.html                 home hub (game cards + nav)
assets/arcade.css          shared design system
games/
  arrow-escape.html        real-time dodge maze
  arrow-exit.html          slide-the-arrow-out puzzle
  memory-match.html        card matching game
```

## Development

Pure static files — just edit and refresh the browser. The three games share the design
tokens and component classes defined in `assets/arcade.css`; each page also ships small
fallback styles so it still renders correctly if opened on its own.
