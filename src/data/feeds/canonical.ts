import { z } from 'zod';
import {
    isDegrees,
    isIcao24,
    isLatitude,
    isLongitude,
    isMeters,
    isMetersPerSecond,
    type AircraftRecord,
    type Degrees,
} from '../../domain/types';
import { readVerticalRate } from '../parser';
import type { ParsedAircraftFeed } from './types';

const CanonicalAircraftSchema = z.object({
    icao24: z.string(),
    callsign: z.string().nullable(),
    lon: z.number(),
    lat: z.number(),
    altitudeMeters: z.number().nullable(),
    velocityMps: z.number().nullable(),
    headingDeg: z.number().nullable(),
    verticalRateMps: z.number().nullable().optional(),
    onGround: z.boolean(),
});

const CanonicalFeedSchema = z.object({
    source: z.string().min(1),
    fetchedAtMs: z.number(),
    observedAtMs: z.number(),
    skippedCount: z.number(),
    aircraft: z.array(CanonicalAircraftSchema),
});

export function parseCanonicalFeed(raw: unknown): ParsedAircraftFeed {
    const parsed = CanonicalFeedSchema.safeParse(raw);
    if (!parsed.success) {
        return {
            kind: 'error',
            message: `Invalid live feed: ${parsed.error.issues[0]?.message ?? 'unknown error'}`,
        };
    }

    const records: AircraftRecord[] = [];
    let skippedCount = parsed.data.skippedCount;

    for (const aircraft of parsed.data.aircraft) {
        const record = toRecord(aircraft);
        if (record === null) {
            skippedCount += 1;
            continue;
        }
        records.push(record);
    }

    return {
        kind: 'ok',
        updatedAtMs: parsed.data.observedAtMs,
        records,
        skippedCount,
    };
}

function toRecord(
    aircraft: z.infer<typeof CanonicalAircraftSchema>,
): AircraftRecord | null {
    const icao24 = aircraft.icao24.trim().toLowerCase();
    if (aircraft.onGround || !isIcao24(icao24)) return null;
    if (!isLongitude(aircraft.lon) || !isLatitude(aircraft.lat)) return null;

    const altitude = aircraft.altitudeMeters ?? 0;
    const velocity = aircraft.velocityMps ?? 0;
    const heading = normalizeHeading(aircraft.headingDeg);
    if (
        !isMeters(altitude) ||
        !isMetersPerSecond(velocity) ||
        heading === null
    ) {
        return null;
    }

    const callsign = aircraft.callsign?.trim() ?? '';
    return {
        meta: {
            id: icao24,
            callsign: callsign.length > 0 ? callsign : icao24,
        },
        lon: aircraft.lon,
        lat: aircraft.lat,
        altitude,
        velocity,
        heading,
        verticalRateMps: readVerticalRate(aircraft.verticalRateMps),
    };
}

function normalizeHeading(value: number | null): Degrees | null {
    const candidate =
        value === null || !Number.isFinite(value)
            ? 0
            : isDegrees(value)
              ? value
              : ((value % 360) + 360) % 360;
    return isDegrees(candidate) ? candidate : null;
}
