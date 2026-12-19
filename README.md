# ternwing-archipelago-flight

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/getter-robo1/ternwing-archipelago-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/getter-robo1/ternwing-archipelago-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Ternwing Archipelago** — a complete flight game in the browser. Pilot a little cream-and-coral prop plane over nine tropical islands: chase and cockpit views, lit instruments with speed/altitude tapes and a heading ribbon, a home runway with edge lights and PAPI, eight glowing sky rings, a cargo drop, a sunset landing and a storm rescue to the lighthouse. Throttle, bank, stall, fuel, damage, gear and flaps all matter; every sortie ends with a scored landing.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or serve `game/` with any static HTTP server and open `game/index.html`. No build step, no network, no dependencies — the 3D renderer, terrain, physics, HUD and audio are all hand-written modules under `game/src/`.

## Controls

- Arrows / WASD (or mouse drag) — pitch and bank
- Shift / Ctrl or mouse wheel — throttle
- Q / E — rudder · G — gear · F — flaps · B / Space — brake
- X — drop cargo · C — chase / cockpit · P — pause · M — menu

## Sorties

1. **Free Flight** — explore the archipelago.
2. **Ring Run** — thread 8 sky rings, then land home.
3. **Cargo Drop** — parachute a crate onto the Palm Cay dock.
4. **Sunset Landing** — bring her down the strip in the last light.
5. **Storm Rescue** — reach the Far Lantern light through the squall.

---

<sub>Entered on [make.fun](https://make.fun/?ref=thf4xkts&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
