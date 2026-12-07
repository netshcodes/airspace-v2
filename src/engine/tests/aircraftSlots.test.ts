import { describe, expect, it } from 'vitest';
import { aircraftFixture } from '../../domain/tests/fixture';
import { AircraftSlots } from '../aircraftSlots';
import { AirspaceController } from '../airspaceController';
import { jsSimulationEngine } from '../jsEngine';

const timing = { staleAfterMs: 5_000, fallbackWindowMs: 1_000 };

describe('AircraftSlots reconciliation', () => {
    it('places a new aircraft on its reported position', () => {
        const slots = new AircraftSlots();
        const record = aircraftFixture({ lon: -80.5, lat: 35.2 });
        slots.reset([record], 0);

        const buffers = slots.getBuffers();
        expect(buffers.count).toBe(1);
        expect(buffers.positions[0]).toBeCloseTo(-80.5, 4);
        expect(buffers.positions[1]).toBeCloseTo(35.2, 4);
        expect(slots.getMeta(0)?.callsign).toBe('TEST1');
    });

    it('keeps the rendered position and eases toward the next fix', () => {
        const slots = new AircraftSlots();
        slots.reset([aircraftFixture({ lon: 0, lat: 0, heading: 90 })], 0);

        slots.reconcile(
            [aircraftFixture({ lon: 1, lat: 0, heading: 90, callsign: 'NEXT' })],
            1_000,
            timing,
        );

        const buffers = slots.getBuffers();
        expect(buffers.positions[0]).toBeCloseTo(0, 4);
        expect(buffers.positions[1]).toBeCloseTo(0, 4);
        expect(slots.getMeta(0)?.callsign).toBe('NEXT');

        slots.applyInterpolation(1_500);
        expect(buffers.positions[0]).toBeCloseTo(0.5, 4);

        slots.applyInterpolation(2_000);
        expect(buffers.positions[0]).toBeCloseTo(1, 4);
        slots.applyInterpolation(2_500);
        expect(buffers.positions[0]).toBeCloseTo(1, 4);
    });

    it('interpolates longitude across the antimeridian instead of through the prime meridian', () => {
        const slots = new AircraftSlots();
        slots.reset([aircraftFixture({ lon: 179.5, lat: 0 })], 0);
        slots.reconcile(
            [aircraftFixture({ lon: -179.5, lat: 0 })],
            1_000,
            timing,
        );

        slots.applyInterpolation(1_500);
        const lon = slots.getBuffers().positions[0] ?? 0;
        expect(Math.abs(lon)).toBeGreaterThan(179);
    });

    it('keeps an aircraft through one missed poll and removes it after the stale window', () => {
        const slots = new AircraftSlots();
        const alpha = aircraftFixture({ id: 'aaaaaa', lon: 1 });
        const bravo = aircraftFixture({ id: 'bbbbbb', lon: 2 });
        const charlie = aircraftFixture({ id: 'cccccc', lon: 3 });
        slots.reset([alpha, bravo, charlie], 0);

        slots.reconcile([alpha, charlie], 1_000, timing);
        expect(slots.getBuffers().count).toBe(3);
        expect(slots.getIndex('bbbbbb')).toBe(1);

        const stats = slots.reconcile([alpha, charlie], 6_000, timing);
        expect(stats.removed).toBe(1);
        expect(slots.getBuffers().count).toBe(2);
        expect(slots.getIndex('bbbbbb')).toBeUndefined();
        expect(slots.getIndex('cccccc')).toBe(1);
        expect(slots.getMeta(1)?.id).toBe('cccccc');
        expect(slots.getBuffers().positions[3]).toBeCloseTo(3, 4);
    });

    it('grows the buffers without dropping an existing aircraft', () => {
        const slots = new AircraftSlots(1);
        slots.reset([aircraftFixture({ id: 'aaaaaa', lon: 4 })], 0);
        slots.reconcile(
            [
                aircraftFixture({ id: 'aaaaaa', lon: 5 }),
                aircraftFixture({ id: 'bbbbbb', lon: 8 }),
            ],
            1_000,
            timing,
        );

        expect(slots.getBuffers().count).toBe(2);
        expect(slots.getBuffers().positions[0]).toBeCloseTo(4, 4);
        expect(slots.getIndex('bbbbbb')).toBe(1);
    });
});

describe('AirspaceController live reconcile', () => {
    it('does not jump an existing slot when a poll arrives', () => {
        const controller = new AirspaceController({ engine: jsSimulationEngine });
        controller.loadRecords([aircraftFixture({ lon: -80, lat: 35 })], 0);
        controller.reconcileRecords(
            [aircraftFixture({ lon: -79, lat: 36 })],
            12_000,
            { staleAfterMs: 24_000, fallbackWindowMs: 12_000 },
        );

        const buffers = controller.getBuffers();
        expect(buffers.positions[0]).toBeCloseTo(-80, 4);
        expect(buffers.positions[1]).toBeCloseTo(35, 4);
        expect(controller.getHeadingRevision()).toBeGreaterThan(0);
    });
});
