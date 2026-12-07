import { describe, expect, it } from 'vitest';
import { flightQueryCandidates, matchCallsign } from '../flightNumber';

describe('flight number normalization', () => {
    it('expands major-carrier IATA flight numbers to ICAO callsigns', () => {
        expect(flightQueryCandidates('ua123')).toEqual(['UAL123', 'UA123']);
        expect(flightQueryCandidates('UA 1515')).toEqual(['UAL1515', 'UA1515']);
        expect(flightQueryCandidates('WN890')).toEqual(['SWA890', 'WN890']);
        expect(flightQueryCandidates('ba117')).toEqual(['BAW117', 'BA117']);
    });

    it('keeps an ICAO callsign and a raw registration as typed', () => {
        expect(flightQueryCandidates('UAL123')).toEqual(['UAL123']);
        expect(flightQueryCandidates('n6545h')).toEqual(['N6545H']);
        expect(flightQueryCandidates('  ')).toEqual([]);
    });

    it('matches the expanded callsign against the current feed', () => {
        const feed = ['N6545H', 'UAL1515', 'SWA3215'];
        expect(matchCallsign(feed, 'UA1515')).toBe('UAL1515');
        expect(matchCallsign(feed, 'UAL1515')).toBe('UAL1515');
        expect(matchCallsign(feed, 'n6545h')).toBe('N6545H');
        expect(matchCallsign(feed, 'ZZ9999')).toBeNull();
    });
});
