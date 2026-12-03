import { type HotBuffers, type SimulationEngine } from './types';
import {
    EARTH_RADIUS_METERS,
    DEG_TO_RAD,
    RAD_TO_DEG,
    MAX_MERCATOR_LAT,
    KINEMATICS_STRIDE,
    POSITION_STRIDE,
} from './constants';

function wrapLongitude(lon: number): number {
    if (lon > 180) return lon - 360;
    if (lon < -180) return lon + 360;
    return lon;
}

function clampLatitude(lat: number): number {
    if (lat > MAX_MERCATOR_LAT) return MAX_MERCATOR_LAT;
    if (lat < -MAX_MERCATOR_LAT) return -MAX_MERCATOR_LAT;
    return lat;
}

export const jsSimulationEngine: SimulationEngine = {
    mode: 'js',

    step(buffers: HotBuffers, deltaSeconds: number): void {
        if (deltaSeconds <= 0 || buffers.count === 0) return;

        const { count, positions, kinematics } = buffers;

        for (let i = 0; i < count; i++) {
            const posIdx = i * POSITION_STRIDE;
            const kinIdx = i * KINEMATICS_STRIDE;

            const lon = positions[posIdx];
            const lat = positions[posIdx + 1];
            const velocity = kinematics[kinIdx];
            const heading = kinematics[kinIdx + 1];

            if (
                lon === undefined ||
                lat === undefined ||
                velocity === undefined ||
                heading === undefined ||
                velocity === 0
            ) {
                continue;
            }

            const distance = velocity * deltaSeconds;
            const headingRad = heading * DEG_TO_RAD;
            const latRad = lat * DEG_TO_RAD;

            // Equirectangular dead-reckoning approximation (accurate for sub-second steps)
            const dLatDeg =
                ((distance * Math.cos(headingRad)) / EARTH_RADIUS_METERS) *
                RAD_TO_DEG;
            const cosLat = Math.max(Math.cos(latRad), 1e-6);
            const dLonDeg =
                ((distance * Math.sin(headingRad)) /
                    (EARTH_RADIUS_METERS * cosLat)) *
                RAD_TO_DEG;

            positions[posIdx] = wrapLongitude(lon + dLonDeg);
            positions[posIdx + 1] = clampLatitude(lat + dLatDeg);
        }
    },
};
