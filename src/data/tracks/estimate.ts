import type { AircraftRecord } from '../../domain/types';
import { offsetLonLat } from '../../engine/geo';
import type { TrackFix } from './types';

/**
 * Builds a short history behind a snapshot aircraft by running its reported
 * speed and heading backward. The newest fix is the snapshot position itself.
 */
export function estimatePastFixes(
    record: AircraftRecord,
    nowMs: number,
    durationMs: number,
    stepMs: number,
): TrackFix[] {
    const fixes: TrackFix[] = [];
    const steps = stepMs > 0 ? Math.floor(durationMs / stepMs) : 0;

    for (let step = steps; step >= 1; step -= 1) {
        const deltaSeconds = (-step * stepMs) / 1000;
        const next = offsetLonLat(
            record.lon,
            record.lat,
            record.velocity,
            record.heading,
            deltaSeconds,
        );
        fixes.push({
            tMs: nowMs + deltaSeconds * 1000,
            lon: next.lon,
            lat: next.lat,
            alt: record.altitude,
            kind: 'estimated',
        });
    }

    fixes.push({
        tMs: nowMs,
        lon: record.lon,
        lat: record.lat,
        alt: record.altitude,
        kind: 'observed',
    });
    return fixes;
}
