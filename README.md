# flight-game

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/charry99/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/charry99/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Ring Runner Skies — a tiny 3D flight game: take off from the strip, thread six gold rings over procedural hills, then come home and land gently.

## Run it

Serve the `game/` folder with any static file server, then open it in a desktop browser:

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

Controls: Shift/Ctrl throttle, W/S pitch, A/D bank and turn, hold the mouse to steer, Space for wheel brake. Mind the stall below 24 m/s, watch the fuel, and land softly — hard arrivals bend the plane.

To hand the entry in the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
