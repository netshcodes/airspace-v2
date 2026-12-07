export type FeedMode = 'live' | 'demo';

export const FEED_MODE_STORAGE_KEY = 'airspace-feed-mode';

export const LIVE_DATA_NOTE =
    'Live data from adsb.lol, limited to 500 requests per day per IP';

export function readStoredFeedMode(stored: string | null): FeedMode {
    return stored === 'demo' ? 'demo' : 'live';
}

export function isRateLimitMessage(message: string): boolean {
    return /429|rate limit|too many requests/i.test(message);
}

/** Any live-feed failure, including the daily cap, leaves Live and explains why. */
export function noticeForFeedFailure(message: string): string {
    if (isRateLimitMessage(message)) {
        return 'Switched to Demo because adsb.lol hit its rate limit of 500 requests per day per IP.';
    }
    return `Switched to Demo because the live feed failed (${message}).`;
}
