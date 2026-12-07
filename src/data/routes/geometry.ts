import { distanceMeters } from '../../engine/geo';

export interface LonLat {
    readonly lon: number;
    readonly lat: number;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const GAP_METERS = 20_000;

/** Great-circle samples, including both endpoints. */
export function greatCircle(from: LonLat, to: LonLat, steps: number): [number, number][] {
    const count = Math.max(2, steps);
    const start = toVector(from);
    const end = toVector(to);
    const omega = Math.acos(clamp(dot(start, end), -1, 1));
    const points: [number, number][] = [];
    for (let index = 0; index < count; index += 1) {
        const t = index / (count - 1);
        points.push(fromVector(slerp(start, end, t, omega)));
    }
    return points;
}

export function buildFlownPath(input: {
    readonly origin: LonLat | null;
    readonly recorded: readonly (readonly [number, number, number])[];
    readonly current: { readonly lon: number; readonly lat: number; readonly alt: number };
}): [number, number, number][] {
    const first = input.recorded[0];
    if (input.origin && !first) {
        return greatCircle(input.origin, input.current, 48).map(([lon, lat], index, arc) => [
            lon,
            lat,
            input.current.alt * (index / Math.max(1, arc.length - 1)),
        ]);
    }

    const points: [number, number, number][] = [];
    if (input.origin && first) {
        const gap = distanceMeters(input.origin.lon, input.origin.lat, first[0], first[1]);
        if (gap > GAP_METERS) {
            const arc = greatCircle(
                input.origin,
                { lon: first[0], lat: first[1] },
                48,
            );
            for (const [lon, lat] of arc.slice(0, -1)) {
                points.push([lon, lat, first[2]]);
            }
        }
    }

    for (const point of input.recorded) {
        points.push([point[0], point[1], point[2]]);
    }

    const last = points[points.length - 1];
    if (!last || distanceMeters(last[0], last[1], input.current.lon, input.current.lat) > 30) {
        points.push([input.current.lon, input.current.lat, input.current.alt]);
    } else {
        last[0] = input.current.lon;
        last[1] = input.current.lat;
        last[2] = input.current.alt;
    }
    return points;
}

export function routeProgress(origin: LonLat, destination: LonLat, current: LonLat): number {
    const total = distanceMeters(origin.lon, origin.lat, destination.lon, destination.lat);
    if (total < 1_000) return 0;
    const done = distanceMeters(origin.lon, origin.lat, current.lon, current.lat);
    return Math.min(1, Math.max(0, done / total));
}

export function buildRemainingPath(
    current: { readonly lon: number; readonly lat: number; readonly alt: number },
    destination: LonLat | null,
): [number, number, number][] | null {
    if (!destination) return null;
    if (distanceMeters(current.lon, current.lat, destination.lon, destination.lat) < 500) {
        return null;
    }
    const arc = greatCircle(current, destination, 64);
    const last = Math.max(1, arc.length - 1);
    return arc.map(([lon, lat], index) => [
        lon,
        lat,
        current.alt * (1 - index / last),
    ]);
}

function toVector(point: LonLat): [number, number, number] {
    const lat = point.lat * DEG;
    const lon = point.lon * DEG;
    const cosLat = Math.cos(lat);
    return [cosLat * Math.cos(lon), cosLat * Math.sin(lon), Math.sin(lat)];
}

function fromVector(vector: [number, number, number]): [number, number] {
    const lon = Math.atan2(vector[1], vector[0]) * RAD;
    const lat = Math.atan2(vector[2], Math.hypot(vector[0], vector[1])) * RAD;
    return [lon, lat];
}

function slerp(
    start: [number, number, number],
    end: [number, number, number],
    t: number,
    omega: number,
): [number, number, number] {
    if (omega < 1e-6) return start;
    const sinOmega = Math.sin(omega);
    const a = Math.sin((1 - t) * omega) / sinOmega;
    const b = Math.sin(t * omega) / sinOmega;
    return [
        a * start[0] + b * end[0],
        a * start[1] + b * end[1],
        a * start[2] + b * end[2],
    ];
}

function dot(a: readonly number[], b: readonly number[]): number {
    return (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
