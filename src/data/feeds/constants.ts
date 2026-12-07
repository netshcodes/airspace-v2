/** Upstream id implemented by the dev proxy. Swap the server adapter to change it. */
export const LIVE_UPSTREAM_ID = 'adsb.lol';

export const SNAPSHOT_URL = '/snapshot.json';

/**
 * Anonymous adsb.lol quota is 500 requests per IP per UTC-aligned day
 * (`x-ratelimit-limit: 500;w=86400`). 12s leaves about 100 minutes of
 * continuous polling and matches a smooth interpolation window.
 */
export const LIVE_POLL_INTERVAL_MS = 12_000;

/** While the snapshot is on screen, retry the live feed without burning the daily quota. */
export const SNAPSHOT_RETRY_MS = 60_000;

/** Drop an aircraft after two missed polls so one sparse response does not flicker it away. */
export const STALE_AIRCRAFT_MS = LIVE_POLL_INTERVAL_MS * 2;

export const LIVE_FAILURES_BEFORE_FALLBACK = 3;

export const MIN_RADIUS_NM = 5;
/** adsb.lol's point query rejects radii above 250 nautical miles. */
export const MAX_RADIUS_NM = 250;

/** Ignore ADS-B positions whose last real fix is older than this. */
export const MAX_SEEN_POS_SECONDS = 45;

export const FEET_TO_METERS = 0.3048;
export const KNOTS_TO_MPS = 0.514444;
