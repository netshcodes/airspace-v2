export const TRACK_SAMPLE_INTERVAL_MS = 1_000;
export const TRACK_MIN_MOVE_METERS = 10;
/** About 20 minutes at one sample per second. Older fixes are dropped in batches. */
export const TRACK_MAX_FIXES = 1_200;
export const TRACK_MAX_AIRCRAFT = 1_000;
/** Offline snapshot has no history, so the first paint back-projects this far. */
export const SNAPSHOT_TRAIL_SEED_MS = 180_000;
export const SNAPSHOT_TRAIL_STEP_MS = 15_000;
/** Visible fade window for TripsLayer. Scrubbing reveals older samples inside this length. */
export const TRAIL_LENGTH_SECONDS = 180;

export interface TrackLimits {
    readonly maxFixes: number;
    readonly maxAircraft: number;
    readonly minMoveMeters: number;
    readonly sampleIntervalMs: number;
}

export const DEFAULT_TRACK_LIMITS: TrackLimits = {
    maxFixes: TRACK_MAX_FIXES,
    maxAircraft: TRACK_MAX_AIRCRAFT,
    minMoveMeters: TRACK_MIN_MOVE_METERS,
    sampleIntervalMs: TRACK_SAMPLE_INTERVAL_MS,
};
