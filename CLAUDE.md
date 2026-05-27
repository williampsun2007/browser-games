# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Git Workflow

After every meaningful unit of work — a new feature, a bug fix, a refactor, a content addition — commit and push immediately so no progress is ever lost.

```bash
git add -A
git commit -m "<type>: <short summary>

<optional body explaining what changed and why>"
git push
```

Commit types: `feat`, `fix`, `refactor`, `style`, `docs`, `chore`.

Keep commits atomic: one logical change per commit. Never batch unrelated changes together. The commit message subject line should be enough for someone to understand what changed without reading the diff.

## Running the Games

No build step. Open either file directly in a browser, or serve locally:

```bash
python -m http.server 8080
# then open http://localhost:8080/game.html or /tictactoe.html
```

## Codebase Overview

Two standalone games, no dependencies, no framework, no bundler.

- **`game.html` + `game.css` + `game.js`** — Top-Down Shooter (the main project)
- **`tictactoe.html`** — self-contained Tic Tac Toe (HTML + CSS + JS in one file)

## Top-Down Shooter Architecture (`game.js`)

Single ~1050-line file. Sections are delimited by `═══` banner comments and follow this order: canvas setup → audio → input → constants → game state globals → utilities → particles → player → enemies → bullets → collision → level system → state management → background → HUD → menu → game over/level clear screens → click handler → screen shake → main loop → init.

### State machine

`gameState` drives everything — the main `loop()` function switches on it each frame:

```
MENU → PLAYING → LEVEL_CLEAR → PLAYING (next wave)
                ↘ PAUSED ↗
                ↘ GAME_OVER → MENU or PLAYING (retry)
```

`setGameState(s)` is the single setter; it handles side-effects (save hi-score on GAME_OVER, reset `levelClearTimer` on LEVEL_CLEAR).

### Rendering

Fixed logical resolution of 900×600. `resizeCanvas()` letterboxes via inline `style.width/height`. All drawing goes through the single `ctx` (Canvas 2D). Every frame calls `ctx.save()` / `ctx.translate(shake.x, shake.y)` / `ctx.restore()` for screen shake.

### Game loop & delta time

`requestAnimationFrame` loop. `dt` (seconds, capped at 0.1) is passed to every `update*` function. All velocities and timers are in real units (px/s, ms) — never in frames.

### Enemy & level system

Enemy archetypes are defined in `ENEMY_DEF` (color, glow, hp, speed, radius, score). Wave parameters are in `LEVEL_DEF` (killGoal, spawn interval ms, allowed types, speedMult). `getLevelData()` returns the current wave config; for `levelIdx` beyond the defined waves it generates infinite scaling entries — so never index `LEVEL_DEF` directly.

Enemy-specific movement and shooting logic lives in `updateEnemies()` (switch on `e.type`); drawing logic lives in `drawEnemy()` (another switch). Adding a new enemy type requires entries in both switches plus `ENEMY_DEF`.

### Collision

All collision is circle-circle via `circleHit(ax, ay, ar, bx, by, br)`. Player bullets are in `bullets[]`; enemy bullets in `eBullets[]`. `handleCollisions()` processes bullet↔enemy, then eBullet↔player, then melee enemy↔player — in that order, returning early after any player hit (invulnerability window `INVULN_MS`).

### Audio

Lazy-initialised `AudioContext` (`ensureAudio()` called on first user gesture). All sound is synthesised via `playTone(freq, type, dur, gain, freqEnd)` — no audio files. `muted` flag short-circuits all playback.

### Input

`keys{}` map updated by `keydown`/`keyup`. `mouse` object tracks canvas-space coordinates (scaled from client coords), `held` (auto-fire), and `clicked` (single-shot, cleared each frame in `updatePlayer`).
