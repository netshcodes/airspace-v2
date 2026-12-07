import { describe, expect, it } from 'vitest';
import { buildFlownPath, buildRemainingPath, greatCircle } from '../geometry';
import { standingDataUrl, resolveFlightRoute, type RouteFetch } from '../lookup';
import { parseRoutePayload } from '../parse';

const ual = {
    callsign: 'UAL1515',
    airport_codes: 'KSFO-KMCI',
    _airports: [
        {
            name: 'San Francisco International Airport',
            icao: 'KSFO',
            iata: 'SFO',
            lat: 37.618999,
            lon: -122.375,
        },
        {
            name: 'Kansas City International Airport',
            icao: 'KMCI',
            iata: 'MCI',
            lat: 39.2976,
            lon: -94.7139,
        },
    ],
};

describe('route lookup parsing', () => {
    it('reads origin and destination from a standing-data document or a routeset array', () => {
        const parsed = parseRoutePayload(ual, 'UAL1515');
        expect(parsed.kind).toBe('known');
        if (parsed.kind !== 'known') return;
        expect(parsed.origin.icao).toBe('KSFO');
        expect(parsed.destination.iata).toBe('MCI');

        const fromArray = parseRoutePayload([ual], 'UAL1515');
        expect(fromArray.kind).toBe('known');
    });

    it('treats a missing or incomplete route as unknown', () => {
        expect(parseRoutePayload({ callsign: 'N12345' }, 'N12345').kind).toBe('unknown');
        expect(parseRoutePayload({ _airports: [ual._airports[0]] }, 'UAL1').kind).toBe('unknown');
        expect(parseRoutePayload([], 'UAL1').kind).toBe('unknown');
    });

    it('uses standing data when the free routeset POST body is empty', async () => {
        const calls: string[] = [];
        const fetchImpl: RouteFetch = async (url, init) => {
            calls.push(`${init?.method ?? 'GET'} ${url}`);
            if (url.includes('/routeset')) {
                return { ok: true, status: 201, text: async () => '' };
            }
            return { ok: true, status: 200, text: async () => JSON.stringify(ual) };
        };

        const route = await resolveFlightRoute('UAL1515', fetchImpl);
        expect(route.kind).toBe('known');
        expect(calls[0]).toContain('POST');
        expect(calls[1]).toBe(standingDataUrl('UAL1515') ? `GET ${standingDataUrl('UAL1515')}` : '');
        expect(standingDataUrl('N6545H')).toBeNull();
    });
});

describe('selected path geometry', () => {
    it('fills the gap before the first recorded point with a great-circle segment', () => {
        const origin = { lon: -122.375, lat: 37.619 };
        const recorded: [number, number, number][] = [
            [-110, 39, 10000],
            [-100, 39.2, 10000],
        ];
        const path = buildFlownPath({
            origin,
            recorded,
            current: { lon: -99, lat: 39.3, alt: 10000 },
        });

        expect(path[0]?.[0]).toBeCloseTo(origin.lon, 3);
        expect(path.some((point) => Math.abs(point[0] - -110) < 0.2)).toBe(true);
        expect(path[path.length - 1]?.[0]).toBeCloseTo(-99, 3);
        expect(path.length).toBeGreaterThan(recorded.length + 2);
    });

    it('draws only the recorded track when the route is unknown, and a remaining arc when it is known', () => {
        const recorded: [number, number, number][] = [
            [-80.9, 35.2, 8000],
            [-80.7, 35.3, 8200],
        ];
        const flown = buildFlownPath({
            origin: null,
            recorded,
            current: { lon: -80.6, lat: 35.35, alt: 8300 },
        });
        expect(flown[0]?.[0]).toBeCloseTo(-80.9, 3);
        expect(flown).toHaveLength(3);

        const remaining = buildRemainingPath(
            { lon: -80.6, lat: 35.35, alt: 8300 },
            { lon: -94.7, lat: 39.3 },
        );
        expect(remaining?.[0]?.[0]).toBeCloseTo(-80.6, 3);
        expect(remaining?.[remaining.length - 1]?.[0]).toBeCloseTo(-94.7, 3);
        expect(buildRemainingPath({ lon: 0, lat: 0, alt: 0 }, null)).toBeNull();
    });

    it('bows a long east-west arc toward the pole', () => {
        const arc = greatCircle({ lon: -122.4, lat: 37.6 }, { lon: -73.8, lat: 40.6 }, 9);
        const mid = arc[4];
        expect(mid?.[1]).toBeGreaterThan((37.6 + 40.6) / 2);
    });
});