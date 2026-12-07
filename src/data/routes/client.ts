import type { FlightRoute } from './types';
import { parseRoutePayload } from './parse';

export async function loadFlightRoute(
    callsign: string,
    signal?: AbortSignal,
): Promise<FlightRoute> {
    const normalized = callsign.trim().toUpperCase();
    if (signal?.aborted) return { kind: 'unknown', callsign: normalized };
    try {
        const response = await fetch(
            `/api/route?callsign=${encodeURIComponent(normalized)}`,
            signal ? { signal, headers: { accept: 'application/json' } } : { headers: { accept: 'application/json' } },
        );
        const raw: unknown = await response.json().catch(() => null);
        if (!response.ok) return { kind: 'unknown', callsign: normalized };
        return parseClientRoute(raw, normalized);
    } catch {
        return { kind: 'unknown', callsign: normalized };
    }
}

export function parseClientRoute(raw: unknown, callsign: string): FlightRoute {
    if (typeof raw !== 'object' || raw === null || !('kind' in raw)) {
        return { kind: 'unknown', callsign };
    }
    if (raw.kind === 'unknown') return { kind: 'unknown', callsign };
    if (raw.kind === 'known') return parseRoutePayload(routeRecord(raw), callsign);
    return { kind: 'unknown', callsign };
}

function routeRecord(raw: object): unknown {
    if (!('origin' in raw) || !('destination' in raw)) return raw;
    const callsign = 'callsign' in raw && typeof raw.callsign === 'string' ? raw.callsign : undefined;
    return {
        callsign,
        _airports: [raw.origin, raw.destination],
    };
}
