import { offsetLonLat } from './geo';
import { type HotBuffers, type SimulationEngine } from './types';
import { KINEMATICS_STRIDE, POSITION_STRIDE } from './constants';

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

            // Equirectangular dead-reckoning approximation (accurate for sub-second steps)
            const next = offsetLonLat(lon, lat, velocity, heading, deltaSeconds);
            positions[posIdx] = next.lon;
            positions[posIdx + 1] = next.lat;
        }
    },
};
