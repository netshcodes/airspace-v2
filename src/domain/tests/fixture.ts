import {
    isDegrees,
    isIcao24,
    isLatitude,
    isLongitude,
    isMeters,
    isMetersPerSecond,
    type AircraftRecord,
} from '../types';

export function aircraftFixture(overrides: {
    readonly id?: string;
    readonly callsign?: string;
    readonly lon?: number;
    readonly lat?: number;
    readonly altitude?: number;
    readonly velocity?: number;
    readonly heading?: number;
    readonly verticalRateMps?: number | null;
} = {}): AircraftRecord {
    const id = overrides.id ?? 'abc123';
    const lon = overrides.lon ?? -80.84;
    const lat = overrides.lat ?? 35.23;
    const altitude = overrides.altitude ?? 10_000;
    const velocity = overrides.velocity ?? 200;
    const heading = overrides.heading ?? 90;
    if (
        !isIcao24(id) ||
        !isLongitude(lon) ||
        !isLatitude(lat) ||
        !isMeters(altitude) ||
        !isMetersPerSecond(velocity) ||
        !isDegrees(heading)
    ) {
        throw new Error(`Invalid aircraft fixture ${id}`);
    }
    return {
        meta: { id, callsign: overrides.callsign ?? 'TEST1' },
        lon,
        lat,
        altitude,
        velocity,
        heading,
        verticalRateMps: overrides.verticalRateMps ?? null,
    };
}
