import { describe, expect, it } from 'vitest';
import {
    isDegrees,
    isIcao24,
    isLatitude,
    isLongitude,
    isMeters,
    isMetersPerSecond,
} from '../types';

describe('domain type guards', () => {
    it('validates 6-char hex ICAO24 transponders', () => {
        expect(isIcao24('a0b1c2')).toBe(true);
        expect(isIcao24('A0B1C2')).toBe(true);
        expect(isIcao24('short')).toBe(false);
        expect(isIcao24('zzzzzz')).toBe(false);
        expect(isIcao24(123456)).toBe(false);
    });

    it('validates longitude and latitude bounds', () => {
        expect(isLongitude(-80.8431)).toBe(true);
        expect(isLongitude(181)).toBe(false);
        expect(isLongitude(Number.NaN)).toBe(false);

        expect(isLatitude(35.2271)).toBe(true);
        expect(isLatitude(-91)).toBe(false);
        expect(isLatitude(Number.POSITIVE_INFINITY)).toBe(false);
    });

    it('validates altitude, speed, and heading', () => {
        expect(isMeters(10_500)).toBe(true);
        expect(isMeters(200_000)).toBe(false);

        expect(isMetersPerSecond(250)).toBe(true);
        expect(isMetersPerSecond(-5)).toBe(false);

        expect(isDegrees(0)).toBe(true);
        expect(isDegrees(360)).toBe(true);
        expect(isDegrees(361)).toBe(false);
    });
});
