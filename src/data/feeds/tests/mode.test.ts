import { describe, expect, it } from 'vitest';
import {
    LIVE_DATA_NOTE,
    isRateLimitMessage,
    noticeForFeedFailure,
    readStoredFeedMode,
} from '../mode';

describe('feed mode', () => {
    it('defaults to live and only accepts an explicit demo choice', () => {
        expect(readStoredFeedMode(null)).toBe('live');
        expect(readStoredFeedMode('live')).toBe('live');
        expect(readStoredFeedMode('demo')).toBe('demo');
        expect(readStoredFeedMode('paper')).toBe('live');
    });

    it('switches a rate-limited or failed live feed to demo and says why', () => {
        expect(isRateLimitMessage('adsb.lol responded HTTP 429')).toBe(true);
        expect(noticeForFeedFailure('adsb.lol responded HTTP 429')).toContain(
            '500 requests per day',
        );
        expect(noticeForFeedFailure('Live feed HTTP 502')).toBe(
            'Switched to Demo because the live feed failed (Live feed HTTP 502).',
        );
        expect(LIVE_DATA_NOTE).toBe(
            'Live data from adsb.lol, limited to 500 requests per day per IP',
        );
    });
});
