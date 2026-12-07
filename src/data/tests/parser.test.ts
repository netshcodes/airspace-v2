import { describe, expect, it } from 'vitest';
import { parseOpenSkyPayload } from '../parser';

// Helper to build a realistic 17-element OpenSky state vector
function makeStateRow(
    overrides: Record<number, string | number | boolean | null> = {}
) {
    const row: (string | number | boolean | null)[] = [
        'a0b1c2', // 0: icao24
        'DAL123  ', // 1: callsign (OpenSky pads with trailing spaces)
        'United States', // 2: origin_country
        1700000000, // 3: time_position
        1700000000, // 4: last_contact
        -80.8431, // 5: lon
        35.2271, // 6: lat
        10000, // 7: baro_altitude
        false, // 8: on_ground
        240.5, // 9: velocity (m/s)
        90.0, // 10: true_track (heading)
        0, // 11: vertical_rate
        null, // 12: sensors
        10250, // 13: geo_altitude
        null, // 14: squawk
        false, // 15: spi
        0, // 16: position_source
    ];

    for (const [index, value] of Object.entries(overrides)) {
        row[Number(index)] = value;
    }
    return row;
}

describe('parseOpenSkyPayload', () => {
    it('parses valid airborne aircraft and trims callsign', () => {
        const result = parseOpenSkyPayload({
            time: 1700000000,
            states: [makeStateRow()],
        });

        expect(result.kind).toBe('ok');
        if (result.kind !== 'ok') return;

        expect(result.updatedAtMs).toBe(1700000000 * 1000);
        expect(result.skippedCount).toBe(0);
        expect(result.records).toHaveLength(1);
        expect(result.records[0]).toEqual({
            meta: { id: 'a0b1c2', callsign: 'DAL123' },
            lon: -80.8431,
            lat: 35.2271,
            altitude: 10250, // prefers geo_altitude over baro_altitude
            velocity: 240.5,
            heading: 90.0,
            verticalRateMps: 0,
        });
    });

    it('skips grounded aircraft and rows with missing or out-of-bounds coordinates', () => {
        const result = parseOpenSkyPayload({
            time: 1700000000,
            states: [
                makeStateRow({ 8: true }), // on ground
                makeStateRow({ 5: null }), // missing lon
                makeStateRow({ 6: 95 }), // invalid lat
                makeStateRow({ 1: '   ' }), // valid, falls back to icao24 for callsign
            ],
        });

        expect(result.kind).toBe('ok');
        if (result.kind !== 'ok') return;

        expect(result.skippedCount).toBe(3);
        expect(result.records).toHaveLength(1);
        expect(result.records[0]?.meta.callsign).toBe('a0b1c2');
    });

    it('returns an error variant for malformed top-level payloads', () => {
        const result = parseOpenSkyPayload({ unexpected: true });
        expect(result.kind).toBe('error');
    });
});
