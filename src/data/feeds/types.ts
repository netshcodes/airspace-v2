import type { AircraftRecord } from '../../domain/types';

/** Viewport query. Upstreams that only support a point convert the box into a capped radius. */
export interface AircraftQuery {
    readonly latitude: number;
    readonly longitude: number;
    readonly radiusNm: number;
}

export interface UpstreamRequest {
    readonly url: string;
    readonly headers: Readonly<Record<string, string>>;
}

/**
 * One live source. The dev proxy calls `buildRequest` and `normalize`;
 * the browser only ever sees {@link CanonicalFeed}.
 */
export interface AircraftUpstream {
    readonly id: string;
    readonly maxRadiusNm: number;
    buildRequest(query: AircraftQuery, apiKey?: string): UpstreamRequest;
    normalize(raw: unknown, fetchedAtMs: number): CanonicalNormalizeResult;
}

export interface CanonicalAircraft {
    readonly icao24: string;
    readonly callsign: string | null;
    readonly lon: number;
    readonly lat: number;
    readonly altitudeMeters: number | null;
    readonly velocityMps: number | null;
    readonly headingDeg: number | null;
    readonly verticalRateMps: number | null;
    readonly onGround: boolean;
}

/** Wire format between the proxy and the client. A new upstream must emit this shape. */
export interface CanonicalFeed {
    readonly source: string;
    readonly fetchedAtMs: number;
    readonly observedAtMs: number;
    readonly skippedCount: number;
    readonly aircraft: readonly CanonicalAircraft[];
}

export type CanonicalNormalizeResult =
    | { readonly kind: 'ok'; readonly feed: CanonicalFeed }
    | { readonly kind: 'error'; readonly message: string };

export type ParsedAircraftFeed =
    | {
          readonly kind: 'ok';
          readonly updatedAtMs: number;
          readonly records: readonly AircraftRecord[];
          readonly skippedCount: number;
      }
    | { readonly kind: 'error'; readonly message: string };
