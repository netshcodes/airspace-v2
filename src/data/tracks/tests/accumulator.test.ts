import { describe, expect, it } from 'vitest';
import { aircraftFixture } from '../../../domain/tests/fixture';
import { DEFAULT_TRACK_LIMITS } from '../constants';
import { TrackAccumulator } from '../accumulator';
import { estimatePastFixes } from '../estimate';
import type { HotBuffers } from '../../../engine/types';

describe('estimatePastFixes', () => {
    it('projects an eastbound aircraft backward to the west and ends on the reported fix', () => {
        const record = aircraftFixture({ lon: 0, lat: 0, velocity: 100, heading: 90 });
        const fixes = estimatePastFixes(record, 60_000, 60_000, 30_000);

        expect(fixes.map((fix) => fix.kind)).toEqual([
            'estimated',
            'estimated',
            'observed',
        ]);
        expect(fixes[0]?.tMs).toBe(0);
        expect(fixes[2]?.tMs).toBe(60_000);
        expect(fixes[0]?.lon).toBeLessThan(0);
        expect(fixes[2]).toMatchObject({ lon: 0, lat: 0, kind: 'observed' });
    });
});

describe('TrackAccumulator', () => {
    const limits = {
        ...DEFAULT_TRACK_LIMITS,
        maxFixes: 5,
        maxAircraft: 2,
        minMoveMeters: 10,
        sampleIntervalMs: 1_000,
    };

    function buffers(points: readonly { lon: number; lat: number; alt?: number }[]): HotBuffers {
        const positions = new Float32Array(points.length * 3);
        points.forEach((point, index) => {
            positions[index * 3] = point.lon;
            positions[index * 3 + 1] = point.lat;
            positions[index * 3 + 2] = point.alt ?? 1_000;
        });
        return {
            count: points.length,
            positions,
            kinematics: new Float32Array(points.length * 2),
        };
    }

    it('samples rendered motion into a session document and ignores tiny moves', () => {
        const accumulator = new TrackAccumulator(limits);
        const alpha = aircraftFixture({ id: 'aaaaaa', callsign: 'ALFA' });
        const metaAt = () => alpha.meta;

        accumulator.sample(buffers([{ lon: 0, lat: 0 }]), metaAt, 1_000);
        accumulator.sample(buffers([{ lon: 0.00001, lat: 0 }]), metaAt, 2_000);
        accumulator.sample(buffers([{ lon: 0.01, lat: 0 }]), metaAt, 3_000);

        const trails = accumulator.getTripTracks();
        expect(trails).toHaveLength(1);
        expect(trails[0]?.path).toHaveLength(2);
        expect(trails[0]?.timestamps[0]).toBe(0);
        expect(trails[0]?.timestamps[1]).toBe(2);

        const session = accumulator.toSessionDocument(3_000);
        expect(session.version).toBe(1);
        expect(session.origin).toBe('live');
        expect(session.startedAtMs).toBe(1_000);
        expect(session.tracks[0]?.fixes.map((fix) => fix.kind)).toEqual([
            'observed',
            'observed',
        ]);
        expect(session.tracks[0]?.icao24).toBe('aaaaaa');
    });

    it('drops the oldest fixes once a track reaches the cap', () => {
        const accumulator = new TrackAccumulator(limits);
        const meta = aircraftFixture({ id: 'aaaaaa' }).meta;
        for (let step = 0; step < 8; step += 1) {
            accumulator.sample(
                buffers([{ lon: step * 0.01, lat: 0 }]),
                () => meta,
                1_000 + step * 1_000,
            );
        }
        const track = accumulator.getTripTracks()[0];
        expect(track?.path.length).toBeLessThanOrEqual(5);
        expect(track?.path[0]?.[0]).toBeGreaterThan(0);
    });

    it('refuses a new aircraft once the session is full', () => {
        const accumulator = new TrackAccumulator(limits);
        const first = aircraftFixture({ id: 'aaaaaa' });
        const second = aircraftFixture({ id: 'bbbbbb' });
        const third = aircraftFixture({ id: 'cccccc' });
        const records = [first, second, third];
        accumulator.sample(
            buffers([
                { lon: 0, lat: 0 },
                { lon: 1, lat: 0 },
                { lon: 2, lat: 0 },
            ]),
            (index) => records[index]?.meta,
            1_000,
        );
        accumulator.sample(
            buffers([
                { lon: 0.1, lat: 0 },
                { lon: 1.1, lat: 0 },
                { lon: 2.1, lat: 0 },
            ]),
            (index) => records[index]?.meta,
            2_000,
        );

        const ids = accumulator.toSessionDocument(2_000).tracks.map((track) => track.icao24);
        expect(ids).toEqual(['aaaaaa', 'bbbbbb']);
    });

    it('seeds estimated snapshot history for the closest aircraft only', () => {
        const accumulator = new TrackAccumulator(limits);
        const near = aircraftFixture({
            id: 'aaaaaa',
            lon: -80.84,
            lat: 35.22,
            velocity: 200,
            heading: 90,
        });
        const far = aircraftFixture({ id: 'bbbbbb', lon: 10, lat: 10, velocity: 200 });
        const farther = aircraftFixture({ id: 'cccccc', lon: 40, lat: 40, velocity: 200 });

        accumulator.seedSnapshot([farther, far, near], 180_000, {
            lon: -80.84,
            lat: 35.22,
        });

        const session = accumulator.toSessionDocument(180_000);
        expect(session.origin).toBe('snapshot');
        expect(session.tracks.map((track) => track.icao24)).toEqual(['aaaaaa', 'bbbbbb']);
        const kinds = session.tracks[0]?.fixes.map((fix) => fix.kind) ?? [];
        expect(kinds[0]).toBe('estimated');
        expect(kinds[kinds.length - 1]).toBe('observed');
        expect(accumulator.getTimeline()?.endSec).toBeGreaterThan(0);
    });
});
