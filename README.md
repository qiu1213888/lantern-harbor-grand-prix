# Lantern Harbor Grand Prix

[![make.fun competition](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/qiu1213888/lantern-harbor-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/qiu1213888/lantern-harbor-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

A top-down kart racer on a lantern-lit harbour circuit at festival night.
Eight karts line up on the grid — you start 5th — and race three laps of a
track that runs the waterfront, folds into a hairpin around the pagoda pond,
and sweeps back past the festival stalls to the chequered finish.

- **The field** — seven AI rivals with their own pace and racing lines, mild
  rubber-banding, kart-to-kart bumps, and a live position tower.
- **Items** — drive through the glowing ? boxes: a Chili Boost, a Soap Slick
  to drop behind you (spins the next kart through it exactly once), and a
  Bubble Shield that eats one hit. Racers who are behind draw stronger
  comebacks, so last place is never hopeless.
- **Driving** — arcade handling with a drift that charges a mini-boost,
  off-track slowdown on the harbour apron, countdown start lights, lap
  counter, race clock, speedometer and drift meter.
- **Finish** — cross first and take the trophy; the results table shows the
  whole field, then R runs it again.

Controls: WASD / arrow keys to drive, Shift to drift, Space to use the held
item, P pause, M mute, R restart — or hold the mouse on the left / right
half of the track to steer. All sound is synthesised with WebAudio; the game
is static files under `game/` and plays offline with no network requests.

## Layout

- `main.ts` — entry program: copies `game/` and `screenshots/` to the output
  directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/src/track.js` — the circuit spline, centreline samples, grid, item boxes.
- `game/src/race.js` — karts, driving physics, AI, items, laps, standings.
- `game/src/render.js` — the harbour backdrop, karts, HUD and overlays.
- `game/src/audio.js` — synthesised engine and effects.
- `game/src/main.js` — input, game loop, banners, staged screenshot scenes.
- `screenshots/` — four real renders (`?shot=grid|race|item|finish`).
