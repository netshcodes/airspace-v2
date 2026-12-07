/**
 * Prevents accidentally swapping Longitude/Latitude or mixing units (m/s vs knots).
 * Brands are ONLY granted by the verifying type guards below—never via `as`.
 */

export type Icao24 = string & { readonly __brand: 'Icao24' };
export type Longitude = number & { readonly __brand: 'Longitude' };
export type Latitude = number & { readonly __brand: 'Latitude' };
export type Meters = number & { readonly __brand: 'Meters' };
export type MetersPerSecond = number & { readonly __brand: 'MetersPerSecond' };
export type Degrees = number & { readonly __brand: 'Degrees' };

const ICAO24_PATTERN = /^[0-9a-f]{6}$/i;

export function isIcao24(value: unknown): value is Icao24 {
    return typeof value === 'string' && ICAO24_PATTERN.test(value);
}

export function isLongitude(value: unknown): value is Longitude {
    return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= -180 &&
        value <= 180
    );
}

export function isLatitude(value: unknown): value is Latitude {
    return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= -90 &&
        value <= 90
    );
}

export function isMeters(value: unknown): value is Meters {
    return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= -1_000 &&
        value <= 100_000
    );
}

export function isMetersPerSecond(value: unknown): value is MetersPerSecond {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function isDegrees(value: unknown): value is Degrees {
    return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= 0 &&
        value <= 360
    );
}

/** Cold-path metadata: immutable for the lifetime of a snapshot. */
export interface AircraftMeta {
    readonly id: Icao24;
    readonly callsign: string;
}

/** Validated record crossing from the data boundary into the simulation controller. */
export interface AircraftRecord {
    readonly meta: AircraftMeta;
    readonly lon: Longitude;
    readonly lat: Latitude;
    readonly altitude: Meters;
    readonly velocity: MetersPerSecond;
    readonly heading: Degrees;
    /** Climb rate in meters per second. Null when the feed did not report one. */
    readonly verticalRateMps: number | null;
}

// Impossible states (e.g., `isLoading: true` + `error: "..."`) cannot be represented.

export type EngineMode = { readonly kind: 'js' } | { readonly kind: 'wasm' };

export type DataSource =
    | { readonly kind: 'snapshot'; readonly url: string }
    | { readonly kind: 'live'; readonly upstream: string }
    | { readonly kind: 'stress-test'; readonly count: number };

export type FeedOrigin = 'live' | 'snapshot';

export type FeedState =
    | { readonly kind: 'idle' }
    | { readonly kind: 'loading'; readonly source: DataSource }
    | {
          readonly kind: 'ready';
          readonly aircraftCount: number;
          readonly updatedAtMs: number;
          readonly origin: FeedOrigin;
          readonly notice: string | null;
      }
    | { readonly kind: 'error'; readonly message: string };

export interface SelectedAircraftTelemetry {
    readonly longitude: number;
    readonly latitude: number;
    readonly altitudeMeters: number;
    readonly velocityMps: number;
    readonly headingDeg: number;
    readonly verticalRateMps: number | null;
}

export type SelectionState =
    | { readonly kind: 'none' }
    | {
          readonly kind: 'selected';
          readonly index: number;
          readonly meta: AircraftMeta;
          readonly isFollowing: boolean;
          readonly telemetry: SelectedAircraftTelemetry;
      };
