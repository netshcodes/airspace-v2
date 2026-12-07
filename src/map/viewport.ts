import { POSITION_STRIDE } from '../engine/constants';
import type { HotBuffers } from '../engine/types';

export interface ViewBounds {
    readonly west: number;
    readonly south: number;
    readonly east: number;
    readonly north: number;
}

const NM_TO_METERS = 1852;
const EQUATOR_MPP_AT_ZOOM_0 = 156543.03392;

/** Zoom whose viewport width is about `spanNm` nautical miles. */
export function zoomForSpanNm(
    latitude: number,
    spanNm: number,
    viewportPx = 1100,
): number {
    const spanMeters = Math.max(1, spanNm) * NM_TO_METERS;
    const metersPerPixel = spanMeters / Math.max(1, viewportPx);
    const lat = Math.min(80, Math.max(-80, latitude)) * (Math.PI / 180);
    const zoom = Math.log2((EQUATOR_MPP_AT_ZOOM_0 * Math.cos(lat)) / metersPerPixel);
    return Math.max(2, Math.min(16, zoom));
}

export function countAircraftInBounds(buffers: HotBuffers, bounds: ViewBounds): number {
    let count = 0;
    for (let index = 0; index < buffers.count; index += 1) {
        const lon = buffers.positions[index * POSITION_STRIDE];
        const lat = buffers.positions[index * POSITION_STRIDE + 1];
        if (lon === undefined || lat === undefined) continue;
        if (contains(bounds, lon, lat)) count += 1;
    }
    return count;
}

function contains(bounds: ViewBounds, lon: number, lat: number): boolean {
    if (lat < bounds.south || lat > bounds.north) return false;
    if (bounds.west <= bounds.east) return lon >= bounds.west && lon <= bounds.east;
    return lon >= bounds.west || lon <= bounds.east;
}
