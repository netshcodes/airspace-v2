import { describe, expect, it } from 'vitest';
import { adsbLolUpstream } from '../../src/data/feeds/adsbLol';
import { parseCanonicalFeed } from '../../src/data/feeds/canonical';
import { AircraftProxy, type FetchLike } from '../aircraftProxy';

const envelope = {
    now: 1_796_663_019_000,
    ac: [
        {
            hex: 'a60d5a',
            flight: 'N4897E  ',
            lat: 35.45,
            lon: -81.34,
            alt_geom: 3125,
            gs: 97.7,
            track: 76,
            seen_pos: 0.2,
        },
    ],
};

function proxyWith(fetchImpl: FetchLike, now: () => number) {
    return new AircraftProxy({
        upstream: adsbLolUpstream,
        fetchImpl,
        now,
        minIntervalMs: 12_000,
        cacheTtlMs: 12_000,
    });
}

describe('AircraftProxy', () => {
    it('normalizes an upstream payload once and serves the cache inside the interval', async () => {
        let nowMs = 1_000_000;
        const calls: string[] = [];
        const fetchImpl: FetchLike = async (url) => {
            calls.push(url);
            return { ok: true, status: 200, json: async () => envelope };
        };
        const proxy = proxyWith(fetchImpl, () => nowMs);
        const url = new URL('http://localhost/api/aircraft?lat=35.22&lon=-80.84&radiusNm=40');

        const first = await proxy.handle(url);
        expect(first.status).toBe(200);
        expect(first.headers['x-airspace-cache']).toBe('miss');
        const parsed = parseCanonicalFeed(first.body);
        expect(parsed.kind).toBe('ok');
        if (parsed.kind === 'ok') {
            expect(parsed.records).toHaveLength(1);
            expect(parsed.records[0]?.meta.callsign).toBe('N4897E');
        }

        nowMs += 1_000;
        const second = await proxy.handle(url);
        expect(second.headers['x-airspace-cache']).toBe('hit');
        expect(calls).toHaveLength(1);

        nowMs += 12_000;
        await proxy.handle(url);
        expect(calls).toHaveLength(2);
    });

    it('does not call upstream again for a nearby box inside the interval', async () => {
        let nowMs = 0;
        let calls = 0;
        const proxy = proxyWith(async () => {
            calls += 1;
            nowMs += 10;
            return { ok: true, status: 200, json: async () => envelope };
        }, () => nowMs);

        await proxy.handle(
            new URL('http://localhost/api/aircraft?lat=35.22&lon=-80.84&radiusNm=40'),
        );
        nowMs += 1_000;
        const coalesced = await proxy.handle(
            new URL('http://localhost/api/aircraft?lat=40&lon=-90&radiusNm=80'),
        );
        expect(coalesced.headers['x-airspace-cache']).toBe('coalesced');
        expect(calls).toBe(1);
    });

    it('returns a client error for a bad query and a bad gateway when upstream fails', async () => {
        const proxy = proxyWith(async () => ({
            ok: false,
            status: 429,
            json: async () => ({}),
        }), () => 5_000);

        const bad = await proxy.handle(new URL('http://localhost/api/aircraft?lat=999'));
        expect(bad.status).toBe(400);

        const down = await proxy.handle(
            new URL('http://localhost/api/aircraft?lat=35&lon=-80&radiusNm=25'),
        );
        expect(down.status).toBe(502);
        expect(down.body).toMatchObject({
            error: 'upstream_unavailable',
            message: 'adsb.lol responded HTTP 429',
        });
    });
});
