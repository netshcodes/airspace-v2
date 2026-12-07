import { z } from 'zod';
import type { FlightRoute, RouteAirport } from './types';

const AirportSchema = z.object({
    name: z.string().nullish(),
    icao: z.string().nullish(),
    iata: z.string().nullish(),
    lat: z.number(),
    lon: z.number(),
});

const RouteRecordSchema = z.object({
    callsign: z.string().nullish(),
    _airports: z.array(AirportSchema).nullish(),
});

/**
 * Accepts a routeset element or the standing-data route document.
 * A route is known only when both ends have coordinates.
 */
export function parseRoutePayload(raw: unknown, callsign: string): FlightRoute {
    const record = unwrapRoute(raw);
    if (!record) return { kind: 'unknown', callsign };

    const airports = record._airports ?? [];
    const origin = toAirport(airports[0]);
    const destination = toAirport(airports[airports.length - 1]);
    if (!origin || !destination || airports.length < 2) {
        return { kind: 'unknown', callsign: record.callsign?.trim() || callsign };
    }
    return {
        kind: 'known',
        callsign: record.callsign?.trim() || callsign,
        origin,
        destination,
    };
}

function unwrapRoute(raw: unknown): z.infer<typeof RouteRecordSchema> | null {
    const list = z.array(z.unknown()).safeParse(raw);
    const candidate = list.success ? list.data[0] : raw;
    if (candidate === undefined) return null;
    const parsed = RouteRecordSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
}

function toAirport(raw: z.infer<typeof AirportSchema> | undefined): RouteAirport | null {
    if (!raw) return null;
    if (!Number.isFinite(raw.lat) || !Number.isFinite(raw.lon)) return null;
    if (raw.lat < -90 || raw.lat > 90 || raw.lon < -180 || raw.lon > 180) return null;
    const icao = raw.icao?.trim().toUpperCase() || raw.iata?.trim().toUpperCase() || '';
    if (icao.length === 0) return null;
    const iata = raw.iata?.trim().toUpperCase() || null;
    return {
        icao,
        iata,
        name: raw.name?.trim() || icao,
        lon: raw.lon,
        lat: raw.lat,
    };
}
