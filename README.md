# Airspace v2

Airspace renders live airborne aircraft in 3D at 60fps with MapLibre GL JS and deck.gl. It replaces an earlier single-flight Leaflet tracker at [track-a-flight.vercel.app](https://track-a-flight.vercel.app) with a GPU rendering pipeline built for thousands of moving aircraft.

Read the architecture breakdown and debugging notes in the case study, [What I learned moving a flight tracker from Leaflet to deck.gl](https://www.netsh.codes/thoughts/what_i_learned_moving_a_flight_tracker_from_leaflet_to_deckgl).

## Demo

Inspiration for final version:

![Demo](public/demo.gif)

## Architecture

The application separates high-frequency simulation data from React UI state.

- **Hot path at 60Hz.** `AirspaceController` runs the `requestAnimationFrame` loop and mutates flat `Float32Array` buffers in place. `positions` stores longitude, latitude, and altitude with a stride of 3. `kinematics` stores velocity in meters per second and heading in degrees with a stride of 2. Each simulation step allocates zero JavaScript objects.
- **Zero React re-renders during animation.** `DeckOverlayBridge` subscribes to `AirspaceController` inside `useEffect` and passes zero-copy `subarray` views to `MapboxOverlay.setProps`. `IconLayer` draws directional icons from `public/flight.svg` flat in 3D map space in one WebGL draw call. Trail playback advances `TripsLayer`'s `currentTime` on that same loop.
- **Cold path at 4Hz.** Callsigns and ICAO24 identifiers live in slot metadata. `useUiStore` receives throttled telemetry updates every 250ms so React components do not re-render at 60fps. Live polls and the trail scrubber are also cold-path UI.
- **Boundary validation.** `parser.ts` validates the OpenSky snapshot with Zod. The live proxy normalizes upstream JSON into a canonical feed, and `parseCanonicalFeed` validates that payload before it becomes branded `AircraftRecord`s.

## Live feed

The map asks `GET /api/aircraft` for the current view. A Vite middleware (`server/aircraftProxy.ts`, attached from `vite.config.ts` for both `vite dev` and `vite preview`) fetches the upstream, caches the response, and enforces a minimum interval. The browser never sees the upstream URL or an API key. A static file host has no middleware, so the client treats a failed proxy the same as an upstream error and falls back to `public/snapshot.json`.

The upstream is `adsb.lol`, behind `AircraftUpstream`. Swap that adapter to change sources. The client only understands the canonical feed.

Polling is every 12 seconds. `AircraftSlots.reconcile` matches aircraft by ICAO24: new aircraft take a free slot, aircraft missing for two polls are removed, and an existing aircraft keeps its rendered position while the frame loop eases it toward the new fix. Dead reckoning still fills the gap after the ease finishes.

## Trails

The Trails toggle draws a deck.gl `TripsLayer` from a client-side session buffer (`TrackAccumulator`). It samples the rendered positions about once a second. Nothing is sent to a server. The buffer's `TrackSessionDocument` (`version: 1`) is the shape a later recorder can store or replay: per-aircraft fixes with `tMs`, lon/lat/alt, and `kind: 'observed' | 'estimated'`.

Offline snapshot mode has only one real fix per aircraft, so the first paint back-projects about three minutes from speed and heading and marks those fixes `estimated`. Live mode does not invent history; trails grow from updates received in the open tab. The scrubber, pause, and live-edge controls move the trail playhead without rendering React at 60Hz.

The map uses the Paper basemap. A Demo/Live control chooses the snapshot or the live feed, and the choice is stored in the browser.

## Interactive camera and selection

When you click an aircraft, `IconLayer` returns `info.index` from binary picking so `DeckOverlayBridge` can read its metadata and live buffer values.

- **Details panel.** `AircraftDetailsPanel` displays the callsign, ICAO24 identifier, altitude in feet, ground speed in knots, heading, and live coordinates.
- **3D pitch compensation.** `computeFollowCenter` projects aircraft altitude forward along the camera pitch and bearing so the tracked aircraft stays centered at any zoom level or tilt angle.
- **Selection ring.** A secondary `ScatterplotLayer` draws a ring around the selected aircraft.
- **Camera lock controls.** When you drag the map, follow mode unlocks and the details panel stays open. When you click **Re-center & Follow**, the camera flies and zooms back to the aircraft.

## Tech stack

This project uses the following libraries and tools.

- React 19 and TypeScript in strict mode with `exactOptionalPropertyTypes`
- Vite 8
- MapLibre GL JS v6 with `react-map-gl/maplibre`
- deck.gl v9 with `@deck.gl/layers`, `@deck.gl/geo-layers`, and `@deck.gl/mapbox`
- Zustand
- Zod
- Vitest

## Getting started

Install Node.js 20 or newer, then run these commands from the repository root.

1. Install dependencies.

```bash
npm install
```

2. Start the development server. The aircraft proxy is part of this server.

```bash
npm run dev
```

Optional: set `ADSB_LOL_API_KEY` in a `.env` file to raise the upstream daily quota. The dev server sends it as `x-api-key`. Leave it unset to use the anonymous quota.

3. Run unit tests, lint, and the typecheck.

```bash
npm test
npm run lint
npx tsc --noEmit
```

4. Build for production. `npm run preview` keeps the proxy. A static host does not, and the map uses the snapshot.

```bash
npm run build
npm run preview
```

## Project structure

The source tree separates boundary parsing, typed-array simulation, and map rendering.

```text
public/
 flight.svg
 snapshot.json
server/
 aircraftProxy.ts
src/
 components/
  AircraftDetailsPanel/
  AirspaceMap/
  DeckOverlayBridge/
  MapChrome/
 data/
  feeds/
  tracks/
  loadSnapshot.ts
  parser.ts
 domain/
  types.ts
 engine/
  airspaceController.ts
  aircraftSlots.ts
  constants.ts
  types.ts
 store/
  uiStore.ts
 App.tsx
 main.tsx
```

## Implementation notes

Two configuration choices prevent WebGL and Web Worker failures with MapLibre GL JS v6 and Vite 8.

- **Explicit worker registration.** `src/main.tsx` imports `maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url` and calls `setWorkerUrl` before React mounts. This registration prevents Vite development pre-bundling from breaking the MapLibre inline worker.
- **Non-interleaved deck.gl overlay.** `DeckOverlayBridge` initializes `MapboxOverlay` with `interleaved: false`. Interleaved depth sharing depends on private MapLibre painter internals that changed in v6.

## Limits

- Anonymous adsb.lol access is 500 requests per IP per day (`x-ratelimit-limit: 500;w=86400`). At a 12 second poll that is about 100 minutes of continuous live use. A 429 or any other upstream failure falls back to the snapshot. While the snapshot is showing, the app retries the live feed once a minute.
- The upstream query is a point and a radius, capped at 250 nautical miles. Zoomed-out views show aircraft around the center of the map, not the whole viewport.
- Trail history lives in the tab: about 20 minutes and 1,000 aircraft. A recorder that persists `TrackSessionDocument` is a later step.
- The offline snapshot is a global OpenSky capture. Its trails before "now" are estimated.

## Roadmap

The simulation loop runs behind a `SimulationEngine` interface that accepts `HotBuffers` and `deltaSeconds`. Planned work builds on this contract.

- Add `TelemetryHUD` to display active aircraft count, frame rate, and frame compute time.
- Add a deterministic 25,000-aircraft stress test generator to benchmark the JavaScript engine.
- Implement a Rust WebAssembly simulation engine that operates on the same `Float32Array` layout for live side-by-side benchmarks.
- Record `TrackSessionDocument` on a server so trails can extend past the current browser session.
