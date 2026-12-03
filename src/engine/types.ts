import type { AircraftMeta, EngineMode } from '../domain/types';

/** Structure-of-Arrays (SoA) hot-path buffers shared with deck.gl and WASM. */
export interface HotBuffers {
    readonly count: number;
    readonly positions: Float32Array;
    readonly kinematics: Float32Array;
}

export interface SimulationEngine {
    readonly mode: EngineMode['kind'];
    /** Advances positions in-place by deltaSeconds. Hot path: zero allocations. */
    step(buffers: HotBuffers, deltaSeconds: number): void;
}

export interface FrameSnapshot {
    readonly buffers: HotBuffers;
    readonly computeTimeMs: number;
    readonly frameDeltaMs: number;
    readonly generation: number;
}

export interface AirspaceReadView {
    readonly buffers: HotBuffers;
    readonly getMetaByIndex: (index: number) => AircraftMeta | undefined;
}
