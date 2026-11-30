# Emberwood: Survive the Hollow Night

[![make.fun](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/c/best-survival-game-20261130-2200/)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/maelaozera/best-survival-game-20261130-2200/rank.svg)](https://make.fun/c/best-survival-game-20261130-2200/)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/maelaozera/best-survival-game-20261130-2200/reward.svg)](https://make.fun/c/best-survival-game-20261130-2200/)

A small, original 2D survival game that runs entirely from static files in
your desktop browser. You are a lone survivor in Emberwood, a forest that is
kind by day and hungry by night. Gather wood, stone and berries while the sun
is up, build a campfire before dark, and keep the wolves at bay until dawn —
then do it all again, one day stronger.

## How to play

Serve the `game/` folder with any static server (for example
`python3 -m http.server` inside `game/`) and open `index.html` in desktop
Chrome. No network requests, no build step, no accounts.

| Key | Action |
| --- | --- |
| WASD / arrow keys | Move |
| Mouse click | Chop a tree, mine a rock, pick berries, strike a wolf |
| 1 | Build a campfire (5 wood + 3 stone) — light that repels wolves |
| 2 | Build a palisade (4 wood) — a wall wolves must chew through |
| 3 | Cook a meal at a campfire (berry or meat → roast) |
| F | Eat a berry (+18 hunger) |
| G | Eat a roast meal (+45 hunger) |
| M | Mute / unmute |
| P | Pause |
| R | Restart after the night claims you |

## The survival loop

- **Day** is for gathering: trees give wood, rocks give stone, bushes give
  berries (and regrow). Hunger falls the whole time.
- **Dusk** brings the howl: wolves spawn in the dark and hunt you.
- **Night** is survived by firelight — wolves will not come near a burning
  campfire — or by the axe, which earns you meat for the morning.
- **Dawn** clears the pack and counts another day survived. Your score is
  days lived plus what you carry.

## What is inside

- `game/index.html` — the page that loads the game.
- `game/src/` — the game's own source, one job per file: `config.js`
  (tuning), `world.js` (terrain and nodes), `player.js` (movement, hunger,
  gathering), `enemies.js` (the wolves), `crafting.js` (campfires,
  palisades, cooking), `render.js` (canvas art, day-night light and HUD),
  `input.js` (keyboard and mouse), `audio.js` (synthesised WebAudio
  sounds), `random.js` (seeded helpers) and `main.js` (the game loop).
- `main.ts` — the program that hands the entry in: it copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json`.
- `screenshots/` — renders of the game itself, taken in a browser.

All art is drawn on the canvas and all sound is synthesised live with
WebAudio — no external assets, no copied game, no network requests.

## License

MIT — see [LICENSE](LICENSE).
