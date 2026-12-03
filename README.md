# Airspace v2

Airspace renders live airborne aircraft in 3D at 60fps with MapLibre GL JS and deck.gl. It replaces an earlier single-flight Leaflet tracker at [track-a-flight.vercel.app](https://track-a-flight.vercel.app) with a GPU rendering pipeline built for thousands of moving aircraft.

Read the architecture breakdown and debugging notes in the case study, [What I learned moving a flight tracker from Leaflet to deck.gl](https://www.netsh.codes/thoughts/what_i_learned_moving_a_flight_tracker_from_leaflet_to_deckgl).

## Demo

Inspiration for final version:

![Demo](public/demo.gif)

## Architecture

The application separates high-frequency simulation data from React UI state.

- **Hot path at 60Hz.** `AirspaceController` runs the `requestAnimationFrame` loop and mutates two flat `Float32Array` buffers in place. `positions` stores longitude, latitude, and altitude with a stride of 3. `kinematics` stores velocity in meters per second and heading in degrees with a stride of 2. Each frame allocates zero JavaScript objects.
- **Zero React re-renders during animation.** `DeckOverlayBridge` subscribes to `AirspaceController` inside `useEffect` and passes zero-copy `subarray` views to `MapboxOverlay.setProps`. `IconLayer` draws directional icons from `public/flight.svg` flat in 3D map space in one WebGL draw call.
- **Cold path at 4Hz.** Callsigns and ICAO24 identifiers live in a parallel `AircraftMeta` array indexed by buffer slot. `useUiStore` receives throttled telemetry updates every 250ms so React components do not re-render at 60fps.
- **Boundary validation.** `parser.ts` validates raw OpenSky Network JSON once with Zod and converts coordinates and identifiers into branded TypeScript types such as `Longitude`, `Latitude`, and `Icao24`.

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
- deck.gl v9 with `@deck.gl/layers` and `@deck.gl/mapbox`
- Zustand
- Zod
- Vitest

## Getting started

Install Node.js 20 or newer, then run these commands from the repository root.

1. Install dependencies.

```bash
npm install
```

2. Start the development server.

```bash
npm run dev
```

3. Run unit tests.

```bash
npm test
```

4. Build for production.

```bash
npm run build
```

## Project structure

The source tree separates boundary parsing, typed-array simulation, and map rendering.

```text
public/
 flight.svg
 snapshot.json
src/
 components/
  AircraftDetailsPanel/
  AirspaceMap/
  DeckOverlayBridge/
 data/
  loadSnapshot.ts
  parser.ts
 domain/
  types.ts
 engine/
  airspaceController.ts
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

## Roadmap

The simulation loop runs behind a `SimulationEngine` interface that accepts `HotBuffers` and `deltaSeconds`. Planned work builds on this contract.

- Add `TelemetryHUD` to display active aircraft count, frame rate, and frame compute time.
- Add a deterministic 25,000-aircraft stress test generator to benchmark the JavaScript engine.
- Implement a Rust WebAssembly simulation engine that operates on the same `Float32Array` layout for live side-by-side benchmarks.
