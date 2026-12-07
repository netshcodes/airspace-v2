import { METERS_TO_FEET, MPS_TO_KNOTS } from './constants';

/**
 * Formats a compass heading as a zero-padded three-digit bearing (e.g. `045°`).
 *
 * @param headingDeg - Heading in degrees.
 * @returns Zero-padded bearing string in `[000°, 359°]`.
 */
export function formatHeading(headingDeg: number): string {
    const normalized = ((Math.round(headingDeg) % 360) + 360) % 360;
    return `${normalized.toString().padStart(3, '0')}°`;
}

export function altitudeFeet(meters: number): number {
    return Math.round(meters * METERS_TO_FEET);
}

export function speedKnots(mps: number): number {
    return Math.round(mps * MPS_TO_KNOTS);
}
