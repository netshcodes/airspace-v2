import type { AircraftMeta, AircraftRecord } from '../domain/types';
import { flightQueryCandidates } from '../search/flightNumber';
import { AircraftSlots, type ReconcileStats, type ReconcileTiming } from './aircraftSlots';
import { MAX_DELTA_SECONDS } from './constants';
import {
    type FrameSnapshot,
    type HotBuffers,
    type SimulationEngine,
} from './types';

type FrameListener = (snapshot: FrameSnapshot) => void;

export class AirspaceController {
    private readonly slots = new AircraftSlots();
    private engine: SimulationEngine;
    private rafId: number | null = null;
    private lastTimestampMs: number | null = null;
    private generation = 0;
    private readonly listeners = new Set<FrameListener>();

    constructor(options: { readonly engine: SimulationEngine }) {
        this.engine = options.engine;
    }

    /** Packs validated domain records into flat SoA Float32Arrays. */
    loadRecords(records: readonly AircraftRecord[], nowMs = Date.now()): void {
        this.slots.reset(records, nowMs);
        this.emit(0, 0);
    }

    /**
     * Merges a live poll into the existing slots. Positions of aircraft that
     * are already on the map stay put until `applyInterpolation` eases them
     * toward the new fix. The animation loop publishes the result.
     */
    reconcileRecords(
        records: readonly AircraftRecord[],
        nowMs: number,
        timing: ReconcileTiming,
    ): ReconcileStats {
        return this.slots.reconcile(records, nowMs, timing);
    }

    setEngine(engine: SimulationEngine): void {
        this.engine = engine;
    }

    getEngineMode(): SimulationEngine['mode'] {
        return this.engine.mode;
    }

    getBuffers(): HotBuffers {
        return this.slots.getBuffers();
    }

    getHeadingRevision(): number {
        return this.slots.revision;
    }

    getMetaByIndex(index: number): AircraftMeta | undefined {
        return this.slots.getMeta(index);
    }

    getIndexByIcao(icao24: string): number | undefined {
        return this.slots.getIndex(icao24);
    }

    findByQuery(query: string): { index: number; meta: AircraftMeta } | null {
        return this.slots.findCallsign(flightQueryCandidates(query));
    }

    getVerticalRate(index: number): number | null {
        return this.slots.getVerticalRate(index);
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
        const buffers = this.slots.getBuffers();

        const startCompute = performance.now();
        this.engine.step(buffers, deltaSeconds);
        this.slots.applyInterpolation(Date.now());
        const computeTimeMs = performance.now() - startCompute;

        this.emit(computeTimeMs, frameDeltaMs);
        this.rafId = requestAnimationFrame(this.tick);
    };

    private emit(computeTimeMs: number, frameDeltaMs: number): void {
        this.generation += 1;
        const snapshot: FrameSnapshot = {
            buffers: this.slots.getBuffers(),
            computeTimeMs,
            frameDeltaMs,
            generation: this.generation,
        };
        for (const listener of this.listeners) {
            listener(snapshot);
        }
    }
}
