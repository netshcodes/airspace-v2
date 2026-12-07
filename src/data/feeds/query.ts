import { MAX_RADIUS_NM, MIN_RADIUS_NM } from './constants';
import type { AircraftQuery } from './types';

const NM_PER_DEGREE_LAT = 60;
const DEG_TO_RAD = Math.PI / 180;

export interface MapViewBox {
    readonly south: number;
    readonly west: number;
    readonly north: number;
    readonly east: number;
    readonly centerLatitude?: number;
    readonly centerLongitude?: number;
}

export function clampRadiusNm(radiusNm: number, maxRadiusNm = MAX_RADIUS_NM): number {
    if (!Number.isFinite(radiusNm)) return MIN_RADIUS_NM;
    return Math.min(maxRadiusNm, Math.max(MIN_RADIUS_NM, Math.round(radiusNm)));
}

/**
 * Turns the visible map into a point-radius query. The radius is the
 * half-diagonal of the box, capped at the upstream maximum, so a city view
 * is covered and a continent view stays inside the API limit.
 */
export function queryFromView(view: MapViewBox): AircraftQuery {
    const latitude = clamp(view.south + (view.north - view.south) / 2, -85, 85);
    const crossesDateline = view.west > view.east;

    if (crossesDateline) {
        return {
            latitude,
            longitude: wrap(view.centerLongitude ?? 180),
            radiusNm: MAX_RADIUS_NM,
        };
    }

    const longitude = wrap(view.west + (view.east - view.west) / 2);
    const midLat = latitude * DEG_TO_RAD;
    const latNm = Math.abs(view.north - view.south) * NM_PER_DEGREE_LAT;
    const lonNm =
        Math.abs(view.east - view.west) * NM_PER_DEGREE_LAT * Math.cos(midLat);
    return {
        latitude,
        longitude,
        radiusNm: clampRadiusNm(Math.hypot(latNm, lonNm) / 2),
    };
}

export function queryAround(
    latitude: number,
    longitude: number,
    spanDeg: number,
): AircraftQuery {
    return queryFromView({
        south: latitude - spanDeg,
        north: latitude + spanDeg,
        west: longitude - spanDeg,
        east: longitude + spanDeg,
    });
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function wrap(lon: number): number {
    if (lon > 180) return lon - 360;
    if (lon < -180) return lon + 360;
    return lon;
}
