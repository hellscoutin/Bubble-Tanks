# Fizz Frontier

A bubble-arena twin-stick shooter: pop hostiles, collect their energy and evolve your craft along eight upgrade
paths, with evolutions, mutations and eight chassis. Plays with mouse and keyboard or touch.

**Play:** open `index.html` in a browser. It is one self-contained file (no external scripts, styles or
assets), so it works straight from disk or from any static host such as GitHub Pages.

## Working on it

The game is written as ES modules in `src/` and bundled into that single file.

```
npm install        # once: installs esbuild
npm run build      # src/ -> dist/index.html and index.html
npm test           # unit checks, stat parity, headless 20-wave smoke test
npm run check      # also fails if the committed HTML is out of date
```

Edit `src/`, never `index.html` or `dist/index.html` (they are generated). Commit the rebuilt HTML with the
source change.

## Layout

```
src/
  main.js        browser entry: wiring and the fixed-timestep loop
  core/          math, seeded RNG, event bus, pools, spatial grid, input/view state, storage
  data/          stats, upgrade paths, mutations, chassis, constants (declarative)
  sim/           the simulation; runs in Node with no DOM
    enemies/     one file per enemy archetype (stats, AI, drawing, telegraph, on-death)
    effects/     build behaviour, registered on hooks (onTick, onFire, onHit, onKill, onHurt, onDash, ...)
  render/        canvas drawing (background cache, world layers, player, overlay, interpolation)
  fx/            event-bus listeners: Web Audio synth and feedback (particles, hit-stop, shake, vibration)
  ui/            DOM HUD, menus, input wiring, styles, HTML template
test/            units, stats parity against the original recalc(), headless smoke test
build.mjs        esbuild bundle + inline into the HTML template
```

### Adding things

- **An enemy:** add `src/sim/enemies/<name>.js` calling `defineEnemy({...})` (see `registry.js` for the fields),
  then import it in `src/sim/game.js`. Give it `unlock: { wave, w }` to join the spawn pool.
- **An upgrade node or mutation:** add it to `src/data/paths.js` or `mutations.js` with stat `mods`
  (`add`, `flat`, `more`, `mul`, `div`, `set`; see `src/data/stats.js`). If it needs behaviour, not just
  numbers, add an effect with `defineEffect({ id, when: s => ..., onKill(e) {...} })` in `src/sim/effects/`.
- **Feedback for an event:** subscribe in `src/fx/juice.js` (or audio) with `on('enemyKilled', ...)`.

The simulation draws all its randomness from the seeded RNG in `src/core/rng.js`; cosmetic randomness
(particles, sounds) uses `crand`/`Math.random`, so a run is reproducible from its seed.
