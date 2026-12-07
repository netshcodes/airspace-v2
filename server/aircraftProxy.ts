import { z } from 'zod';
import type { AircraftQuery, AircraftUpstream } from '../src/data/feeds/types';
import { clampRadiusNm } from '../src/data/feeds/query';

const ProxyQuerySchema = z.object({
    lat: z.number().gte(-90).lte(90),
    lon: z.number().gte(-180).lte(180),
    radiusNm: z.number().positive(),
});

export interface ProxyResult {
    readonly status: number;
    readonly body: unknown;
    readonly headers: Readonly<Record<string, string>>;
}

export interface FetchResponse {
    readonly ok: boolean;
    readonly status: number;
    json(): Promise<unknown>;
}

export type FetchLike = (
    input: string,
    init?: { readonly headers?: Record<string, string>; readonly signal?: AbortSignal },
) => Promise<FetchResponse>;

export interface AircraftProxyOptions {
    readonly upstream: AircraftUpstream;
    readonly fetchImpl: FetchLike;
    readonly now: () => number;
    readonly minIntervalMs: number;
    readonly cacheTtlMs: number;
    readonly apiKey?: string;
}

/**
 * Shared cache and upstream interval for every browser tab on this dev server.
 * The handler is framework-free so tests can drive it without Vite.
 */
export class AircraftProxy {
    private lastUpstreamAtMs: number | null = null;
    private lastSuccess: ProxyResult | null = null;
    private inflight: Promise<ProxyResult> | null = null;
    private readonly cache = new Map<string, { expiresAtMs: number; result: ProxyResult }>();

    constructor(private readonly options: AircraftProxyOptions) {}

    async handle(url: URL): Promise<ProxyResult> {
        const parsed = parseProxyQuery(url, this.options.upstream.maxRadiusNm);
        if (parsed.kind === 'error') return parsed.result;

        const key = cacheKey(parsed.query);
        const nowMs = this.options.now();
        const cached = this.readFresh(key, nowMs);
        if (cached) return withCache(cached, 'hit');

        if (this.inflight) {
            await this.inflight;
            const after = this.readFresh(key, this.options.now());
            if (after) return withCache(after, 'hit');
            if (this.lastSuccess) return withCache(this.lastSuccess, 'coalesced');
        }

        if (this.withinInterval(nowMs)) {
            if (this.lastSuccess) return withCache(this.lastSuccess, 'coalesced');
            return {
                status: 429,
                body: {
                    error: 'throttled',
                    message: 'Upstream interval has not elapsed.',
                },
                headers: {},
            };
        }

        const run = this.load(parsed.query, key);
        this.inflight = run;
        try {
            return await run;
        } finally {
            this.inflight = null;
        }
    }

    private async load(query: AircraftQuery, key: string): Promise<ProxyResult> {
        this.lastUpstreamAtMs = this.options.now();
        const apiKey = this.options.apiKey;
        const request = apiKey
            ? this.options.upstream.buildRequest(query, apiKey)
            : this.options.upstream.buildRequest(query);

        let response: FetchResponse;
        try {
            response = await this.options.fetchImpl(request.url, {
                headers: { ...request.headers },
                signal: AbortSignal.timeout(8_000),
            });
        } catch (error: unknown) {
            return this.failure(
                error instanceof Error ? error.message : 'Upstream request failed',
            );
        }

        if (!response.ok) {
            return this.failure(
                `${this.options.upstream.id} responded HTTP ${response.status}`,
            );
        }

        let raw: unknown;
        try {
            raw = await response.json();
        } catch {
            return this.failure(`Invalid JSON from ${this.options.upstream.id}`);
        }

        const normalized = this.options.upstream.normalize(raw, this.options.now());
        if (normalized.kind === 'error') return this.failure(normalized.message);

        const result: ProxyResult = {
            status: 200,
            body: normalized.feed,
            headers: { 'x-airspace-source': this.options.upstream.id },
        };
        this.cache.set(key, {
            expiresAtMs: this.options.now() + this.options.cacheTtlMs,
            result,
        });
        this.lastSuccess = result;
        this.prune();
        return withCache(result, 'miss');
    }

    private failure(message: string): ProxyResult {
        return {
            status: 502,
            body: { error: 'upstream_unavailable', message },
            headers: { 'x-airspace-source': this.options.upstream.id },
        };
    }

    private readFresh(key: string, nowMs: number): ProxyResult | null {
        const entry = this.cache.get(key);
        if (!entry) return null;
        if (entry.expiresAtMs <= nowMs) {
            this.cache.delete(key);
            return null;
        }
        return entry.result;
    }

    private withinInterval(nowMs: number): boolean {
        return (
            this.lastUpstreamAtMs !== null &&
            nowMs - this.lastUpstreamAtMs < this.options.minIntervalMs
        );
    }

    private prune(): void {
        if (this.cache.size <= 8) return;
        const nowMs = this.options.now();
        for (const [key, entry] of this.cache) {
            if (entry.expiresAtMs <= nowMs) this.cache.delete(key);
        }
    }
}

export function parseProxyQuery(
    url: URL,
    maxRadiusNm: number,
): { kind: 'ok'; query: AircraftQuery } | { kind: 'error'; result: ProxyResult } {
    const latRaw = url.searchParams.get('lat');
    const lonRaw = url.searchParams.get('lon');
    const radiusRaw = url.searchParams.get('radiusNm');
    if (latRaw === null || lonRaw === null || radiusRaw === null) {
        return { kind: 'error', result: badQuery() };
    }

    const parsed = ProxyQuerySchema.safeParse({
        lat: Number(latRaw),
        lon: Number(lonRaw),
        radiusNm: Number(radiusRaw),
    });
    if (!parsed.success) return { kind: 'error', result: badQuery() };

    return {
        kind: 'ok',
        query: {
            latitude: parsed.data.lat,
            longitude: parsed.data.lon,
            radiusNm: clampRadiusNm(parsed.data.radiusNm, maxRadiusNm),
        },
    };
}

function badQuery(): ProxyResult {
    return {
        status: 400,
        body: {
            error: 'bad_query',
            message: 'lat, lon, and radiusNm are required numbers.',
        },
        headers: {},
    };
}

function cacheKey(query: AircraftQuery): string {
    const radius = Math.round(query.radiusNm / 10) * 10;
    return `${query.latitude.toFixed(1)}:${query.longitude.toFixed(1)}:${radius}`;
}

function withCache(
    result: ProxyResult,
    cache: 'hit' | 'miss' | 'coalesced',
): ProxyResult {
    return {
        status: result.status,
        body: result.body,
        headers: { ...result.headers, 'x-airspace-cache': cache },
    };
}
