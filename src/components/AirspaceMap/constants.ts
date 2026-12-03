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

export const AIRCRAFT_LAYER_ID = 'aircraft-icons';
export const AIRCRAFT_ICON_NAME = 'aircraft';
export const AIRCRAFT_FILL_COLOR: [number, number, number, number] = [
    56, 189, 248, 235,
];
export const AIRCRAFT_ICON_SIZE_METERS = 9000;
export const AIRCRAFT_ICON_MIN_PX = 10;
export const AIRCRAFT_ICON_MAX_PX = 26;

export const AIRCRAFT_ICON_ATLAS_URL = '/flight.svg';

export const AIRCRAFT_ICON_MAPPING = {
    [AIRCRAFT_ICON_NAME]: {
        x: 0,
        y: 0,
        width: 64,
        height: 64,
        anchorX: 32,
        anchorY: 32,
        mask: true,
    },
};

export const METERS_PER_DEGREE_LAT = 111_320;
export const MAX_FOLLOW_PITCH_DEG = 85;

export const SELECTED_RING_LAYER_ID = 'selected-aircraft-ring';
export const SELECTED_RING_COLOR: [number, number, number, number] = [
    250, 204, 21, 240,
];
export const SELECTED_RING_RADIUS_METERS = 6500;
export const SELECTED_RING_MIN_PX = 16;
export const SELECTED_RING_MAX_PX = 34;
