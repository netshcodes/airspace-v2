import { describe, expect, it } from 'vitest';
import { jsSimulationEngine } from '../jsEngine';
import type { HotBuffers } from '../types';

function makeSinglePlaneBuffer(params: {
    lon: number;
    lat: number;
    alt: number;
    velocity: number;
    heading: number;
}): HotBuffers {
    return {
        count: 1,
        positions: new Float32Array([params.lon, params.lat, params.alt]),
        kinematics: new Float32Array([params.velocity, params.heading]),
    };
}

describe('jsSimulationEngine', () => {
    it('moves an aircraft due north along latitude when heading is 0 degrees', () => {
        const buffers = makeSinglePlaneBuffer({
            lon: -80,
            lat: 35,
            alt: 10_000,
            velocity: 250, // m/s
            heading: 0, // North
        });

        jsSimulationEngine.step(buffers, 10); // 2,500 meters north

        expect(buffers.positions[0]).toBeCloseTo(-80, 5);
        expect(buffers.positions[1]).toBeGreaterThan(35);
        expect(buffers.positions[2]).toBe(10_000); // altitude unchanged
    });

    it('moves an aircraft due east along longitude when heading is 90 degrees', () => {
        const buffers = makeSinglePlaneBuffer({
            lon: 0,
            lat: 0,
            alt: 10_000,
            velocity: 250,
            heading: 90, // East
        });

        jsSimulationEngine.step(buffers, 10);

        expect(buffers.positions[0]).toBeGreaterThan(0);
        expect(buffers.positions[1]).toBeCloseTo(0, 5);
    });

    it('wraps longitude across the antimeridian (+180 -> -180)', () => {
        const buffers = makeSinglePlaneBuffer({
            lon: 179.99,
            lat: 0,
            alt: 10_000,
            velocity: 500,
            heading: 90,
        });

        jsSimulationEngine.step(buffers, 10);

        expect(buffers.positions[0]).toBeLessThan(-179);
    });
});
