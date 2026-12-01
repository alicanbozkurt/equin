# Isle in December: snow lying on the ground, roofs and trees

Task: task-1796081423-sgwuzy (asked by the user). Follows task-1796079685-yg2bku (falling snow).

## Context

In December snow falls over the Isle (`renderer/web/internal/surprises.ts` `drawSnow`), but the island
itself stays in summer: green meadow, clear roofs, leafy trees. The flakes read as an overlay.
The island should look snow-dusted — ground, paths, roofs, trees, scenery — in the same
watercolour-and-ink hand, at every zoom and time of day.

What exists today (all paths under `plugins/apps/plugins/isle/plugins/`):

- **One fact, read per frame**: `isSnowSeason(new Date())` in `engine.ts` `drawFrame`. Nothing else knows the season.
- **Ground**: `ground-pixels.ts` `groundPixel` colours water / sand / meadow / hills per pixel; it runs on the
  page and in bake workers (`bake.worker.ts`, jobs `ground` and `preview` in `bake-protocol.ts`). `ground.ts`
  `bakeGroundTile` draws the texture over it (tufts, tussocks, wildflowers, stones, hachures). Cached in
  `engine.ground` / `previews`; roads, squares and lots are painted per tile by `paint.ts` in `buildTile`.
- **Scenery**: sprites (`sprites.ts`, `foliage.ts`), painted lazily once. One precedent for a variant chosen
  at draw time: `props.lamp.day / night` through `SceneEnv.lamp()` (`scene.ts`).
- **Buildings**: `BuildingSpec.paint(g, PaintState)` painted once per time of day into `BuildingArt`
  (`buildings.ts`), which is thrown away and rebuilt by `setTime`. 18 bespoke buildings
  (`plugins/apps/plugins/*/plugins/isle-building/core/*.ts`) plus generated ones (`buildings/core/internal`).
- **Light**: dusk and night are a multiply tint over the whole frame, so a snowy bake needs no night variant.

Surveyed: the bespoke buildings share no roof funnel. 6 paint a kit `Face` through `oblique.fill` + `shingles`
/ `metal`; 3 paint a kit `Face` by hand; 7 are domes, tents and facets on hand paths; 2 have no roof. So snow
on roof planes cannot be added in one kit function without guessing (`fittings.metal` also paints rocket
bodies; `shingles` has no state). Generated buildings do have one funnel: `walls.ts` `roofCover`.

## Design

### 1. Snow is one piece of engine state

- `engine.setSnow(on: boolean)`, the twin of `setTime`: cross-fades from the last frame (same `timeFade`),
  then drops what was baked for the other season — `ground`, `gJobs`, `previews` (re-queued as
  `islandsChanged` does), `tileCache`, `BuildingArt`.
- `drawFrame` reads `this.snow` for the falling flakes; `isSnowSeason` is no longer read per frame.
- `world-view`: `useSnow(override)` beside `useTimeOfDay` (`web/internal/time.ts`): the calendar's answer
  (`isSnowSeason`, moved to `world-view/core` next to `dayPhaseAt`), re-read by one re-armed timeout at the
  next month boundary (capped at 12 h: `setTimeout` cannot hold a month). No interval.
- Config `isleConfig.snow` (`world-view/core/config.ts`): `auto` (December) / `on` / `off`, like `time`.
  It lets anyone see or switch off the winter look, and makes it testable outside December.
- The growth exhibit (`dev/exhibits/internal/growth.tsx`) gets a Snow toggle.

### 2. Ground, in the bake

- `groundPixel(H, E, snow)`; `groundKernel` / `previewKernel` take `snow`; the `ground` and `preview` jobs
  carry it (`bake-protocol.ts`, `bake-pool.ts`, `bake.worker.ts`). Same code on page and worker, so
  `dev/e2e/bake-identity.ts` still holds.
- Snowy meadow: the existing washes mixed toward a warm-white snow with cool blue-lavender in the hollows
  (the same `fbm` fields that vary the meadow now), grass showing through where the turf was worn or damp
  (`meadowBare`, near the banks), hills white on the lit side and blue in shade, the same granulation and
  brush strokes on top. Sand: a thin dusting away from the wet line. Water and the water mask: unchanged.
- `bakeGroundTile(…, snow)`: no wildflowers, sparse dry tufts poking through, stones and pebbles capped,
  hachures in a cool grey, a few drift lines.
- `paint.ts` (`paintRoads`, `paintSquareVerge`, `paintSquare`, `paintLot`) take `snow`: trodden earth stays
  along the middle of a road, snow lies along its edges and in patches; squares and lots dusted.

### 3. Scenery

- Trees and bushes (`foliage.ts`): `makeTrees(snow)` / `makeBushes(snow)` — `paintMass` lays snow on the lit
  top of each leaf mass, spruce tiers carry it on each bough. Same boxes (`fit`), so nothing moves.
- Everything else that stands (boulders, lamps, well, stumps, props, dock, bridges): a generic
  **snow cap** — `snowCap(canvas)` in `kit.ts`: snow settles along the top edges of a painting's solid
  silhouette (the painting minus itself shifted down, thresholded like the hover silhouette so shadows get
  none, tinted, drawn back). Compositing only, no readback.
- `SpriteSet` exposes each seasonal sprite as a lazily painted pair; `SceneEnv` gains `snow()` and the
  scene picks at draw time, as it does for the lamp.

### 4. Buildings

- **Contract**: `PaintState.snow: boolean` (required, beside `night` / `dusk`). `engine.paintState` sets it.
- **Kit**: `snow` helpers in `buildings/core` (new `internal/snow.ts`, exported from `core/index.ts`):
  `snow.cover(g, pts | path, rnd, { eave })` — a blanket over an upward surface, thinning to let the
  covering show near the eave, a soft blue shadow under its lower lip, a broken ink edge; `snow.cap(...)`
  for a ledge, a sill, a chimney top.
- **Generated buildings**: `roofCover` (and the direct roof calls in `internal/paint.ts`) lay
  `snow.cover` when `s.snow` — every generated building is snowy with no further work.
- **Bespoke buildings (18)**: each lays `snow.cover` / `snow.cap` on its own roof planes, domes, awnings
  and tops inside `if (s.snow)`. They are different drawings, so this is 18 small edits, done by parallel
  agents with one worked example (the gatehouse) as the pattern.
- **Baseline for all, forever**: `BuildingArt.bake` applies the same `snowCap` to the finished painting, so
  ridges, chimney tops, tower tops and yard props carry snow even on a building that ignores `s.snow`.
  The cap lies inside the silhouette: hit masks, hover art and footprints are unaffected.
  `No flaw`: a building that forgets `s.snow` still reads wintry; the type cannot require art.
- `testBuildingFootprint` (`buildings/core/testing/building-footprint.ts`) adds one snowy state (day), so a
  building's snow cannot leave its declared footprint; `stateFor` gets `snow: false`.

### Not in scope

Frozen water, footprints in the snow, snow on people, signposts and labels, the Undercroft.

## Files

- `renderer/web/internal`: `engine.ts`, `ground-pixels.ts`, `ground.ts`, `paint.ts`, `bake-protocol.ts`,
  `bake-pool.ts`, `bake.worker.ts`, `kit.ts`, `sprites.ts`, `foliage.ts`, `scene.ts`, `buildings.ts`,
  `surprises.ts`.
- `buildings/core`: `spec.ts`, `index.ts`, `internal/snow.ts` (new), `internal/walls.ts`,
  `internal/paint.ts`, `testing/building-footprint.ts`.
- `world-view`: `core/config.ts`, `core/` (season), `web/internal/time.ts`, `web/components/isle-view.tsx`.
- `dev/exhibits/internal/growth.tsx`, `dev/e2e/bake-identity.ts` (pass snow).
- `plugins/apps/plugins/*/plugins/isle-building/core/<building>.ts` × 18.
- Docs: isle / renderer / buildings `CLAUDE.md` prose where they describe the bakes.

## Verification

- `./equin test plugins/apps/plugins/isle` and the 18 `isle-building` suites (footprint with snow); a new
  `ground-pixels.test.ts`: snow changes meadow pixels, leaves water pixels and the mask identical.
- `./equin build`, then on this build with `snow: on` and `time` held at day / dusk / night: screenshots at
  zoom out, default and zoomed in (`e2e-harness/e2e/screenshot.ts`), reviewed by eye; `snow: off` matches
  main. `register_before_after` for the user.
- `dev/e2e/bake-identity.ts` (worker = page pixels) and `world-view/e2e/perf-sweep.ts` before / after, to
  state the measured cost.
