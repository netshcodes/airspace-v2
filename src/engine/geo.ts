import {
    DEG_TO_RAD,
    EARTH_RADIUS_METERS,
    MAX_MERCATOR_LAT,
    RAD_TO_DEG,
} from './constants';

export function wrapLongitude(lon: number): number {
    if (lon > 180) return lon - 360;
    if (lon < -180) return lon + 360;
    return lon;
}

export function clampLatitude(lat: number): number {
    if (lat > MAX_MERCATOR_LAT) return MAX_MERCATOR_LAT;
    if (lat < -MAX_MERCATOR_LAT) return -MAX_MERCATOR_LAT;
    return lat;
}

/**
 * Moves a point by dead reckoning. Negative `deltaSeconds` projects backward
 * along the same heading, which the offline trail seed uses.
 */
export function offsetLonLat(
    lon: number,
    lat: number,
    velocityMps: number,
    headingDeg: number,
    deltaSeconds: number,
): { lon: number; lat: number } {
    const distance = velocityMps * deltaSeconds;
    const headingRad = headingDeg * DEG_TO_RAD;
    const latRad = lat * DEG_TO_RAD;
    const dLatDeg =
        ((distance * Math.cos(headingRad)) / EARTH_RADIUS_METERS) * RAD_TO_DEG;
    const cosLat = Math.max(Math.cos(latRad), 1e-6);
    const dLonDeg =
        ((distance * Math.sin(headingRad)) / (EARTH_RADIUS_METERS * cosLat)) *
        RAD_TO_DEG;

    return {
        lon: wrapLongitude(lon + dLonDeg),
        lat: clampLatitude(lat + dLatDeg),
    };
}

export function distanceMeters(
    lon1: number,
    lat1: number,
    lon2: number,
    lat2: number,
): number {
    const midLat = ((lat1 + lat2) / 2) * DEG_TO_RAD;
    const dLat = (lat2 - lat1) * DEG_TO_RAD;
    const dLon = (lon2 - lon1) * DEG_TO_RAD * Math.cos(midLat);
    return Math.hypot(dLon, dLat) * EARTH_RADIUS_METERS;
}
