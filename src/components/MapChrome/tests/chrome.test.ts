import { describe, expect, it } from 'vitest';
import { formatTimeline, PlaybackClock } from '../playbackClock';
import { hashIcao, listThemePaints, trailColor } from '../themes';

describe('PlaybackClock', () => {
    it('follows the live edge, holds a scrub, and catches back up', () => {
        const clock = new PlaybackClock();
        expect(clock.readTime(10_000, 0, 10)).toBe(10);
        expect(clock.isFollowLive()).toBe(true);

        clock.scrub(4);
        expect(clock.previewTime(12_000, 0, 12)).toBe(4);
        expect(clock.isFollowLive()).toBe(false);

        clock.play(12_000);
        expect(clock.readTime(13_500, 0, 20)).toBeCloseTo(5.5, 5);

        clock.readTime(40_000, 0, 20);
        expect(clock.isFollowLive()).toBe(true);
        expect(clock.readTime(40_000, 0, 40)).toBe(40);
    });

    it('formats session seconds', () => {
        expect(formatTimeline(75.9)).toBe('1:15');
    });
});

describe('trail themes', () => {
    it('keeps a stable color for an ICAO and only recolors blueprint layers', () => {
        expect(hashIcao('abc123')).toBe(hashIcao('abc123'));
        expect(hashIcao('abc123')).not.toBe(hashIcao('abc124'));

        const palette = [
            [1, 2, 3],
            [4, 5, 6],
        ] as const;
        expect(trailColor('abc123', palette)).toEqual(trailColor('abc123', palette));

        const layers = [
            { id: 'background', type: 'background' },
            { id: 'water', type: 'fill' },
            { id: 'road_motorway', type: 'line' },
            { id: 'place_city', type: 'symbol' },
        ];
        expect(listThemePaints('neon', layers)).toEqual([]);
        expect(listThemePaints('paper', layers)).toEqual([]);
        expect(listThemePaints('blueprint', layers)).toEqual([
            { layerId: 'background', prop: 'background-color', value: '#071426' },
            { layerId: 'water', prop: 'fill-color', value: '#0b3a5c' },
            { layerId: 'road_motorway', prop: 'line-color', value: '#9ad7f5' },
        ]);
    });
});
