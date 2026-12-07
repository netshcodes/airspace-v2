import type { FeedOrigin, Icao24 } from '../../domain/types';

/**
 * One fix in a track. `estimated` points are client-side back-projection from
 * a static snapshot. A recorder should persist `observed` fixes and can replay
 * this document without knowing about deck.gl.
 */
export interface TrackFix {
    readonly tMs: number;
    readonly lon: number;
    readonly lat: number;
    readonly alt: number;
    readonly kind: 'observed' | 'estimated';
}

export interface TrackSessionTrack {
    readonly icao24: Icao24;
    readonly callsign: string;
    readonly fixes: readonly TrackFix[];
}

/** Versioned session a backend recorder can store or feed back later. */
export interface TrackSessionDocument {
    readonly version: 1;
    readonly origin: FeedOrigin;
    readonly startedAtMs: number;
    readonly updatedAtMs: number;
    readonly tracks: readonly TrackSessionTrack[];
}

/** Render path consumed by deck.gl TripsLayer. Timestamps are seconds since `startedAtMs`. */
export interface TripTrack {
    icao24: Icao24;
    callsign: string;
    path: [number, number, number][];
    timestamps: number[];
}
