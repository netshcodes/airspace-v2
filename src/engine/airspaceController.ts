import type { AircraftMeta, AircraftRecord } from '../domain/types';
import {
    type FrameSnapshot,
    type HotBuffers,
    type SimulationEngine,
} from './types';
import {
    MAX_DELTA_SECONDS,
    KINEMATICS_STRIDE,
    POSITION_STRIDE,
} from './constants';

type FrameListener = (snapshot: FrameSnapshot) => void;

function createEmptyBuffers(): HotBuffers {
    return {
        count: 0,
        positions: new Float32Array(0),
        kinematics: new Float32Array(0),
    };
}

export class AirspaceController {
    private buffers: HotBuffers = createEmptyBuffers();
    private metadata: readonly AircraftMeta[] = [];
    private engine: SimulationEngine;
    private rafId: number | null = null;
    private lastTimestampMs: number | null = null;
    private generation = 0;
    private readonly listeners = new Set<FrameListener>();

    constructor(options: { readonly engine: SimulationEngine }) {
        this.engine = options.engine;
    }

    /** Packs validated domain records into flat SoA Float32Arrays. */
    loadRecords(records: readonly AircraftRecord[]): void {
        const count = records.length;
        const positions = new Float32Array(count * POSITION_STRIDE);
        const kinematics = new Float32Array(count * KINEMATICS_STRIDE);
        const metadata: AircraftMeta[] = new Array(count);

        for (let i = 0; i < count; i++) {
            const rec = records[i];
            if (!rec) continue;

            const posIdx = i * POSITION_STRIDE;
            positions[posIdx] = rec.lon;
            positions[posIdx + 1] = rec.lat;
            positions[posIdx + 2] = rec.altitude;

            const kinIdx = i * KINEMATICS_STRIDE;
            kinematics[kinIdx] = rec.velocity;
            kinematics[kinIdx + 1] = rec.heading;

            metadata[i] = rec.meta;
        }

        this.buffers = { count, positions, kinematics };
        this.metadata = metadata;
        this.generation++;

        this.notify({
            buffers: this.buffers,
            computeTimeMs: 0,
            frameDeltaMs: 0,
            generation: this.generation,
        });
    }

    setEngine(engine: SimulationEngine): void {
        this.engine = engine;
    }

    getEngineMode(): SimulationEngine['mode'] {
        return this.engine.mode;
    }

    getBuffers(): HotBuffers {
        return this.buffers;
    }

    getMetaByIndex(index: number): AircraftMeta | undefined {
        return this.metadata[index];
    }

    subscribe(listener: FrameListener): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    start(): void {
        if (this.rafId !== null) return;
        this.lastTimestampMs = null;
        this.rafId = requestAnimationFrame(this.tick);
    }

    stop(): void {
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
        this.lastTimestampMs = null;
    }

    private readonly tick = (timestampMs: number): void => {
        const prevMs = this.lastTimestampMs ?? timestampMs;
        this.lastTimestampMs = timestampMs;

        const frameDeltaMs = timestampMs - prevMs;
        const deltaSeconds = Math.min(frameDeltaMs / 1000, MAX_DELTA_SECONDS);

        const startCompute = performance.now();
        this.engine.step(this.buffers, deltaSeconds);
        const computeTimeMs = performance.now() - startCompute;

        this.generation++;
        this.notify({
            buffers: this.buffers,
            computeTimeMs,
            frameDeltaMs,
            generation: this.generation,
        });

        this.rafId = requestAnimationFrame(this.tick);
    };

    private notify(snapshot: FrameSnapshot): void {
        for (const listener of this.listeners) {
            listener(snapshot);
        }
    }
}
