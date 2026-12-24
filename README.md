# Moto Rush

A 2D side-scrolling dirt-bike jump game. Jump over rocks, logs, barriers and cones, ride stunt ramps, grab coin arcs, land flips and hit speed boosts across three biomes: Sunny Foothills, Red Rock Canyon and Snowy Summit.

Play: https://ruralraven.github.io/moto-rush/

## Modes
- **Endless Ride** – ride as far as you can and beat your best distance.
- **Checkpoint Run** – reach the checkered finish gate. Each finished stage unlocks the next, longer stage.

## Controls
| Action | Keyboard | Touch |
| --- | --- | --- |
| Jump (double-tap in air for Air Hop when unlocked) | Space / ↑ / W | JUMP |
| Brake / Backflip in air | ← / A | ◄ BRAKE |
| Gas / Frontflip in air | → / D | ► GAS |
| Turbo Boost (when the ⚡ gauge is full) | Shift / E / B | ⚡ BOOST |
| Pause | P / Esc | ⏸ |
| Mute | M | 🔊 |
| Play again | Enter / Space | PLAY AGAIN |

Landing a frontflip or backflip gives +50 coins and an instant boost.
You start each run with 3 hearts. Bumping a rock costs one heart and gives a short moment of safety.

## Garage
Spend coins earned in runs (no real money):
- Bikes: Trail Spark (free), Canyon Viper (fast), Turbo Blaze (stronger boost), Cloud Hopper (higher jumps, Air Hop, smooth landings)
- Upgrades (levels 1–5): Engine Speed, Jump Springs (Air Hop at level 3), Boost Tank

Progress is saved in the browser with localStorage.

## Files
- `index.html`, `styles.css`
- `src/config.js` – tuning, bikes, upgrades, save data
- `src/physics.js` – terrain, level generation, bike physics
- `src/renderer.js` – canvas drawing
- `src/audio.js` – sound effects made with the Web Audio API
- `src/game.js` – loop, input, HUD, menus, garage
- `tools/sim_test.mjs` – logic checks (`node tools/sim_test.mjs`)

Pure static ES modules, no build step.
