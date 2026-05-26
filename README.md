# Browser Games

A collection of browser-based games built with vanilla HTML, CSS, and JavaScript.

## Games

### 🎯 Top-Down Shooter (`game.html`)
A fast-paced top-down shooter with:
- **4 enemy types** — Grunt, Runner, Tank, and Shooter, each with unique behaviour
- **5+ waves** of escalating difficulty (infinite scaling beyond wave 5)
- **Mouse aiming** and keyboard movement (WASD / Arrow keys)
- Particle effects, screen shake, muzzle flash, and procedural sound (Web Audio API)
- High-score persistence via `localStorage`

**Controls:**
| Key | Action |
|---|---|
| WASD / Arrow keys | Move |
| Mouse | Aim |
| Left click / hold | Fire |
| P | Pause / Resume |
| M | Mute / Unmute |

### ⭕ Tic Tac Toe (`tictactoe.html`)
Classic Tic Tac Toe with:
- **2-player** local mode
- **vs AI** mode powered by a minimax algorithm (unbeatable)
- Scoreboard that persists across rounds

## Running Locally

Just open either HTML file in a modern browser — no build step or server required.

```
# Example with VS Code Live Server, Python, or any static server:
python -m http.server 8080
```

Then visit `http://localhost:8080/game.html` or `http://localhost:8080/tictactoe.html`.
