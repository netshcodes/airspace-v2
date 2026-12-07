import { resolveFlightRoute, type RouteFetch } from '../src/data/routes/lookup';
import type { FlightRoute } from '../src/data/routes/types';

const ROUTE_CACHE_MS = 6 * 60 * 60 * 1000;

interface CacheEntry {
    readonly expiresAtMs: number;
    readonly route: FlightRoute;
}

/**
 * Route lookups stay off the aircraft poll interval. `/api/0/routeset` is
 * documented as quota-free; results are cached so a selected callsign is
 * resolved once per server process.
 */
export class RouteProxy {
    private readonly cache = new Map<string, CacheEntry>();

    constructor(
        private readonly options: {
            readonly fetchImpl: RouteFetch;
            readonly now: () => number;
            readonly apiKey?: string;
        },
    ) {}

    async handle(url: URL): Promise<{
        status: number;
        body: FlightRoute | { error: string; message: string };
        headers: Record<string, string>;
    }> {
        const callsign = url.searchParams.get('callsign')?.trim() ?? '';
        if (callsign.length === 0) {
            return {
                status: 400,
                body: { error: 'bad_query', message: 'callsign is required.' },
                headers: {},
            };
        }
        const key = callsign.toUpperCase();
        const nowMs = this.options.now();
        const cached = this.cache.get(key);
        if (cached && cached.expiresAtMs > nowMs) {
            return { status: 200, body: cached.route, headers: { 'x-airspace-cache': 'hit' } };
        }

        const apiKey = this.options.apiKey;
        const route = apiKey
            ? await resolveFlightRoute(key, this.options.fetchImpl, apiKey)
            : await resolveFlightRoute(key, this.options.fetchImpl);
        this.cache.set(key, { expiresAtMs: nowMs + ROUTE_CACHE_MS, route });
        return { status: 200, body: route, headers: { 'x-airspace-cache': 'miss' } };
    }
}
