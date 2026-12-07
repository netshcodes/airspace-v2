import { wrapLongitude } from './geo';

export function smoothstep01(t: number): number {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
}

export function lerp(from: number, to: number, t: number): number {
    return from + (to - from) * t;
}

/** Shortest-path longitude blend so a fix across the antimeridian does not cross the map. */
export function lerpLongitude(from: number, to: number, t: number): number {
    let delta = to - from;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    return wrapLongitude(from + delta * t);
}
