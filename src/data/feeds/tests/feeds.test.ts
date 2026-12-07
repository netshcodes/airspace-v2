import { describe, expect, it } from 'vitest';
import { adsbLolUpstream } from '../adsbLol';
import { parseCanonicalFeed } from '../canonical';
import { queryFromView } from '../query';

const airborne = {
    hex: 'A60D5A',
    flight: 'N4897E  ',
    lat: 35.456884,
    lon: -81.346689,
    alt_baro: 3150,
    alt_geom: 3125,
    gs: 97.7,
    track: 76.39,
    seen_pos: 0.078,
};

describe('adsb.lol upstream', () => {
    it('builds a point-radius request and keeps an API key off the URL', () => {
        const request = adsbLolUpstream.buildRequest(
            { latitude: 35.2271, longitude: -80.8431, radiusNm: 40.2 },
            'secret-key',
        );
        expect(request.url).toBe(
            'https://api.adsb.lol/v2/lat/35.2271/lon/-80.8431/dist/40',
        );
        expect(request.headers['x-api-key']).toBe('secret-key');
        expect(request.url).not.toContain('secret-key');
    });

    it('converts feet and knots into canonical aircraft and skips unusable rows', () => {
        const result = adsbLolUpstream.normalize(
            {
                now: 1_700_000_000,
                ac: [
                    airborne,
                    { ...airborne, hex: 'a7b4ea', alt_baro: 'ground', alt_geom: null },
                    { ...airborne, hex: '~abc123' },
                    { ...airborne, hex: 'abc12' },
                    { ...airborne, hex: 'bbbbbb', seen_pos: 90 },
                    { ...airborne, hex: 'cccccc', lat: null },
                    { unexpected: true },
                ],
            },
            50_000,
        );

        expect(result.kind).toBe('ok');
        if (result.kind !== 'ok') return;
        expect(result.feed.observedAtMs).toBe(1_700_000_000_000);
        expect(result.feed.fetchedAtMs).toBe(50_000);
        expect(result.feed.aircraft).toEqual([
            {
                icao24: 'a60d5a',
                callsign: 'N4897E',
                lon: -81.346689,
                lat: 35.456884,
                altitudeMeters: 3125 * 0.3048,
                velocityMps: 97.7 * 0.514444,
                headingDeg: 76.39,
                verticalRateMps: null,
                onGround: false,
            },
        ]);
        expect(result.feed.skippedCount).toBe(6);
    });

    it('rejects a payload that is not an ADS-B envelope', () => {
        const result = adsbLolUpstream.normalize({ states: [] }, 0);
        expect(result.kind).toBe('error');
    });
});

describe('parseCanonicalFeed', () => {
    it('validates the proxy payload and falls back to the icao when the callsign is blank', () => {
        const result = parseCanonicalFeed({
            source: 'adsb.lol',
            fetchedAtMs: 10,
            observedAtMs: 2_000,
            skippedCount: 1,
            aircraft: [
                {
                    icao24: 'abc123',
                    callsign: null,
                    lon: -80.1,
                    lat: 35.2,
                    altitudeMeters: null,
                    velocityMps: null,
                    headingDeg: null,
                    onGround: false,
                },
                {
                    icao24: 'bbbbbb',
                    callsign: 'SKIP',
                    lon: 0,
                    lat: 0,
                    altitudeMeters: 100,
                    velocityMps: 10,
                    headingDeg: 0,
                    onGround: true,
                },
            ],
        });

        expect(result.kind).toBe('ok');
        if (result.kind !== 'ok') return;
        expect(result.updatedAtMs).toBe(2_000);
        expect(result.records).toHaveLength(1);
        expect(result.records[0]?.meta).toEqual({ id: 'abc123', callsign: 'abc123' });
        expect(result.records[0]?.altitude).toBe(0);
        expect(result.skippedCount).toBe(2);
    });

    it('returns an error for a malformed envelope', () => {
        expect(parseCanonicalFeed({ aircraft: [] }).kind).toBe('error');
    });
});

describe('queryFromView', () => {
    it('covers a city viewport and caps a continental one at 250nm', () => {
        const city = queryFromView({
            south: 35.1,
            north: 35.4,
            west: -81.0,
            east: -80.6,
        });
        expect(city.radiusNm).toBeGreaterThan(5);
        expect(city.radiusNm).toBeLessThan(40);

        const continent = queryFromView({
            south: 25,
            north: 48,
            west: -100,
            east: -70,
        });
        expect(continent.radiusNm).toBe(250);
    });

    it('uses the maximum radius when the view crosses the antimeridian', () => {
        const query = queryFromView({
            south: 10,
            north: 20,
            west: 170,
            east: -170,
            centerLongitude: 180,
        });
        expect(query.radiusNm).toBe(250);
        expect(query.longitude).toBe(180);
    });
});
