import { ICAO_TO_IATA } from '../../search/airlines';
import { parseRoutePayload } from './parse';
import type { FlightRoute } from './types';

const ROUTESET_URL = 'https://api.adsb.lol/api/0/routeset';

export interface RouteFetchResponse {
    readonly ok: boolean;
    readonly status: number;
    text(): Promise<string>;
}

export type RouteFetch = (
    input: string,
    init?: { readonly method?: string; readonly headers?: Record<string, string>; readonly body?: string },
) => Promise<RouteFetchResponse>;

/**
 * adsb.lol documents `POST /api/0/routeset` as quota `free` (not part of the
 * 500/day aircraft cap) under the ODbL. As of 7 Dec 2026 that POST answers
 * HTTP 201 with an empty body, so a miss falls through to the standing-data
 * JSON file the metered `GET /api/0/route/{callsign}` redirects to.
 */
export async function resolveFlightRoute(
    callsign: string,
    fetchImpl: RouteFetch,
    apiKey?: string,
): Promise<FlightRoute> {
    const normalized = callsign.trim().toUpperCase();
    if (normalized.length === 0) return { kind: 'unknown', callsign: normalized };

    const fromRouteset = await postRouteset(normalized, fetchImpl, apiKey);
    if (fromRouteset?.kind === 'known') return fromRouteset;

    const standing = standingDataUrl(normalized);
    if (!standing) return { kind: 'unknown', callsign: normalized };

    try {
        const response = await fetchImpl(standing, { headers: { accept: 'application/json' } });
        if (!response.ok) return { kind: 'unknown', callsign: normalized };
        const text = await response.text();
        if (text.trim().length === 0) return { kind: 'unknown', callsign: normalized };
        return parseRoutePayload(JSON.parse(text) as unknown, normalized);
    } catch {
        return { kind: 'unknown', callsign: normalized };
    }
}

export function standingDataUrl(callsign: string): string | null {
    const normalized = callsign.trim().toUpperCase();
    if (!/^[A-Z]{3}\d/.test(normalized)) return null;
    const iata = ICAO_TO_IATA[normalized.slice(0, 3)];
    if (!iata) return null;
    return `https://vrs-standing-data.adsb.lol/routes/${iata}/${encodeURIComponent(normalized)}.json`;
}

async function postRouteset(
    callsign: string,
    fetchImpl: RouteFetch,
    apiKey?: string,
): Promise<FlightRoute | null> {
    const headers: Record<string, string> = {
        accept: 'application/json',
        'content-type': 'application/json',
    };
    if (apiKey) headers['x-api-key'] = apiKey;
    try {
        const response = await fetchImpl(ROUTESET_URL, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                planes: [{ callsign, lat: 0, lng: 0 }],
            }),
        });
        if (!response.ok) return null;
        const text = await response.text();
        if (text.trim().length === 0) return null;
        const route = parseRoutePayload(JSON.parse(text) as unknown, callsign);
        return route.kind === 'known' ? route : null;
    } catch {
        return null;
    }
}
