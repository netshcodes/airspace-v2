export const MAP_STYLE =
    'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

export const SNAPSHOT_URL = '/snapshot.json';

export const INITIAL_VIEW_STATE = {
    longitude: -80.8431,
    latitude: 35.2271,
    zoom: 5.5,
    pitch: 50,
    bearing: 0,
} as const;

export const MAX_PITCH = 85;
export const TELEMETRY_INTERVAL_MS = 250; // Update React HUD at ~4Hz, not 60Hz

export const AIRCRAFT_LAYER_ID = 'aircraft-scatterplot';
export const AIRCRAFT_FILL_COLOR: [number, number, number, number] = [
    56, 189, 248, 220,
];
export const AIRCRAFT_RADIUS_METERS = 2500;
export const AIRCRAFT_RADIUS_MIN_PX = 2.5;
export const AIRCRAFT_RADIUS_MAX_PX = 8;
