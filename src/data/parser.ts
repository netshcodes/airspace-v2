import { z } from 'zod';
import {
    isDegrees,
    isIcao24,
    isLatitude,
    isLongitude,
    isMeters,
    isMetersPerSecond,
    type AircraftRecord,
} from '../domain/types';

// OpenSky returns each aircraft as a positional tuple to minimize JSON payload size.
const OpenSkyStateValueSchema = z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
]);

const OpenSkyResponseSchema = z.object({
    time: z.number(),
    states: z.array(z.array(OpenSkyStateValueSchema)).nullable(),
});

// Positional indices defined by the OpenSky Network REST API
const IDX = {
    ICAO24: 0,
    CALLSIGN: 1,
    LON: 5,
    LAT: 6,
    BARO_ALT: 7,
    ON_GROUND: 8,
    VELOCITY: 9,
    HEADING: 10,
    VERTICAL_RATE: 11,
    GEO_ALT: 13,
} as const;

export type OpenSkyParseResult =
    | {
          readonly kind: 'ok';
          readonly updatedAtMs: number;
          readonly records: readonly AircraftRecord[];
          readonly skippedCount: number;
      }
    | {
          readonly kind: 'error';
          readonly message: string;
      };

export function readVerticalRate(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    if (value < -50 || value > 50) return null;
    return value;
}

export function parseOpenSkyPayload(raw: unknown): OpenSkyParseResult {
    const parsed = OpenSkyResponseSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            kind: 'error',
            message: `Invalid OpenSky payload: ${parsed.error.issues[0]?.message ?? 'unknown error'}`,
        };
    }

    const { time, states } = parsed.data;
    if (states === null) {
        return {
            kind: 'ok',
            updatedAtMs: time * 1000,
            records: [],
            skippedCount: 0,
        };
    }

    const records: AircraftRecord[] = [];
    let skippedCount = 0;

    for (const row of states) {
        const icao24 = row[IDX.ICAO24];
        const onGround = row[IDX.ON_GROUND];
        const lon = row[IDX.LON];
        const lat = row[IDX.LAT];

        // Skip grounded aircraft or rows with invalid/missing required fields
        if (
            onGround === true ||
            !isIcao24(icao24) ||
            !isLongitude(lon) ||
            !isLatitude(lat)
        ) {
            skippedCount++;
            continue;
        }

        // Prefer geometric altitude, fallback to barometric, then 0m
        const rawAlt = row[IDX.GEO_ALT] ?? row[IDX.BARO_ALT] ?? 0;
        const rawVelocity = row[IDX.VELOCITY] ?? 0;
        const rawHeading = row[IDX.HEADING] ?? 0;

        if (
            !isMeters(rawAlt) ||
            !isMetersPerSecond(rawVelocity) ||
            !isDegrees(rawHeading)
        ) {
            skippedCount++;
            continue;
        }

        const rawCallsign = row[IDX.CALLSIGN];
        const callsign =
            typeof rawCallsign === 'string' && rawCallsign.trim().length > 0
                ? rawCallsign.trim()
                : icao24;

        records.push({
            meta: { id: icao24, callsign },
            lon,
            lat,
            altitude: rawAlt,
            velocity: rawVelocity,
            heading: rawHeading,
            verticalRateMps: readVerticalRate(row[IDX.VERTICAL_RATE]),
        });
    }

    return {
        kind: 'ok',
        updatedAtMs: time * 1000,
        records,
        skippedCount,
    };
}
