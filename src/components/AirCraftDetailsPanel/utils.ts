import { METERS_TO_FEET, MPS_TO_KNOTS } from './constants';

/**
 * Formats altitude in meters as aviation feet (e.g. `34,500 ft`).
 *
 * @param meters - Barometric or geometric altitude in meters.
 * @returns Human-readable altitude string in feet.
 */
export function formatAltitudeFeet(meters: number): string {
    return `${Math.round(meters * METERS_TO_FEET).toLocaleString()} ft`;
}

/**
 * Formats ground speed in meters per second as knots (e.g. `465 kt`).
 *
 * @param mps - Ground speed in meters per second.
 * @returns Human-readable speed string in knots.
 */
export function formatSpeedKnots(mps: number): string {
    return `${Math.round(mps * MPS_TO_KNOTS)} kt`;
}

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
