import { z } from 'zod';
import { isIcao24, isLatitude, isLongitude, isMeters, isMetersPerSecond, isDegrees } from '../../domain/types';
import {
    FEET_TO_METERS,
    KNOTS_TO_MPS,
    LIVE_UPSTREAM_ID,
    MAX_RADIUS_NM,
    MAX_SEEN_POS_SECONDS,
} from './constants';
import { clampRadiusNm } from './query';
import type {
    AircraftQuery,
    AircraftUpstream,
    CanonicalAircraft,
    CanonicalNormalizeResult,
} from './types';

const AdsbAircraftSchema = z.object({
    hex: z.string(),
    flight: z.string().nullish(),
    lat: z.number().nullish(),
    lon: z.number().nullish(),
    alt_baro: z.union([z.number(), z.string()]).nullish(),
    alt_geom: z.number().nullish(),
    gs: z.number().nullish(),
    track: z.number().nullish(),
    baro_rate: z.number().nullish(),
    seen_pos: z.number().nullish(),
});

const AdsbEnvelopeSchema = z.object({
    ac: z.array(z.unknown()).nullish(),
    now: z.number().nullish(),
});

/**
 * adsb.lol speaks the ADS-B Exchange v2 dialect: a point and a radius, with
 * altitude in feet and ground speed in knots. This adapter is the only place
 * that knows that.
 */
export const adsbLolUpstream: AircraftUpstream = {
    id: LIVE_UPSTREAM_ID,
    maxRadiusNm: MAX_RADIUS_NM,

    buildRequest(query: AircraftQuery, apiKey?: string) {
        const radius = Math.round(clampRadiusNm(query.radiusNm, MAX_RADIUS_NM));
        const headers: Record<string, string> = {
            accept: 'application/json',
            'user-agent': 'airspace-v2',
        };
        if (apiKey) headers['x-api-key'] = apiKey;

        return {
            url: `https://api.adsb.lol/v2/lat/${query.latitude.toFixed(4)}/lon/${query.longitude.toFixed(4)}/dist/${radius}`,
            headers,
        };
    },

    normalize(raw: unknown, fetchedAtMs: number): CanonicalNormalizeResult {
        if (!isAdsbEnvelope(raw)) {
            return {
                kind: 'error',
                message: 'Invalid adsb.lol payload: Not an ADS-B aircraft feed',
            };
        }
        const envelope = AdsbEnvelopeSchema.safeParse(raw);
        if (!envelope.success) {
            return {
                kind: 'error',
                message: `Invalid adsb.lol payload: ${envelope.error.issues[0]?.message ?? 'unknown error'}`,
            };
        }

        const aircraft: CanonicalAircraft[] = [];
        let skippedCount = 0;
        for (const row of envelope.data.ac ?? []) {
            const parsed = AdsbAircraftSchema.safeParse(row);
            if (!parsed.success) {
                skippedCount += 1;
                continue;
            }
            const canonical = toCanonical(parsed.data);
            if (canonical === null) {
                skippedCount += 1;
                continue;
            }
            aircraft.push(canonical);
        }

        return {
            kind: 'ok',
            feed: {
                source: LIVE_UPSTREAM_ID,
                fetchedAtMs,
                observedAtMs: toMillis(envelope.data.now, fetchedAtMs),
                skippedCount,
                aircraft,
            },
        };
    },
};

function isAdsbEnvelope(raw: unknown): raw is Record<string, unknown> {
    return (
        typeof raw === 'object' &&
        raw !== null &&
        !Array.isArray(raw) &&
        ('ac' in raw || 'now' in raw)
    );
}

function toCanonical(row: z.infer<typeof AdsbAircraftSchema>): CanonicalAircraft | null {
    const icao24 = row.hex.trim().toLowerCase();
    if (!isIcao24(icao24)) return null;
    if (typeof row.seen_pos === 'number' && row.seen_pos > MAX_SEEN_POS_SECONDS) {
        return null;
    }
    if (typeof row.lat !== 'number' || typeof row.lon !== 'number') return null;
    if (!isLatitude(row.lat) || !isLongitude(row.lon)) return null;

    const altitude = readAltitude(row.alt_baro, row.alt_geom);
    if (altitude === null || altitude.onGround) return null;
    if (!isMeters(altitude.meters)) return null;

    const knots = typeof row.gs === 'number' && row.gs > 0 ? row.gs : 0;
    const velocity = knots * KNOTS_TO_MPS;
    if (!isMetersPerSecond(velocity)) return null;

    const heading = normalizeHeading(row.track);
    if (heading === null) return null;

    const trimmed = row.flight?.trim() ?? '';
    return {
        icao24,
        callsign: trimmed.length > 0 ? trimmed : null,
        lon: row.lon,
        lat: row.lat,
        altitudeMeters: altitude.meters,
        velocityMps: velocity,
        headingDeg: heading,
        verticalRateMps: readClimbRate(row.baro_rate),
        onGround: false,
    };
}

function readAltitude(
    altBaro: number | string | null | undefined,
    altGeom: number | null | undefined,
): { meters: number; onGround: boolean } | null {
    if (altBaro === 'ground') return { meters: 0, onGround: true };
    if (typeof altGeom === 'number') return { meters: altGeom * FEET_TO_METERS, onGround: false };
    if (typeof altBaro === 'number') return { meters: altBaro * FEET_TO_METERS, onGround: false };
    if (typeof altBaro === 'string') return null;
    return { meters: 0, onGround: false };
}

function normalizeHeading(track: number | null | undefined) {
    if (track == null || !Number.isFinite(track)) return isDegrees(0) ? 0 : null;
    if (isDegrees(track)) return track;
    const wrapped = ((track % 360) + 360) % 360;
    return isDegrees(wrapped) ? wrapped : null;
}

/** readsb `baro_rate` is feet per minute. */
function readClimbRate(feetPerMinute: number | null | undefined): number | null {
    if (typeof feetPerMinute !== 'number' || !Number.isFinite(feetPerMinute)) return null;
    const mps = feetPerMinute * 0.00508;
    if (mps < -50 || mps > 50) return null;
    return mps;
}

function toMillis(now: number | null | undefined, fetchedAtMs: number): number {
    if (now == null || !Number.isFinite(now)) return fetchedAtMs;
    return now < 1e11 ? now * 1000 : now;
}
