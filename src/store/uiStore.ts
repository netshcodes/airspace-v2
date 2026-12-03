import { create } from 'zustand';
import type { EngineMode, FeedState, SelectionState } from '../domain/types';

export interface TelemetryStats {
    readonly fps: number;
    readonly computeTimeMs: number;
}

interface UiState {
    readonly feedState: FeedState;
    readonly engineMode: EngineMode;
    readonly selection: SelectionState;
    readonly telemetry: TelemetryStats;
    setFeedState: (feedState: FeedState) => void;
    setEngineMode: (engineMode: EngineMode) => void;
    setSelection: (selection: SelectionState) => void;
    setTelemetry: (telemetry: TelemetryStats) => void;
}

export const useUiStore = create<UiState>((set) => ({
    feedState: { kind: 'idle' },
    engineMode: { kind: 'js' },
    selection: { kind: 'none' },
    telemetry: { fps: 0, computeTimeMs: 0 },
    setFeedState: (feedState) => set({ feedState }),
    setEngineMode: (engineMode) => set({ engineMode }),
    setSelection: (selection) => set({ selection }),
    setTelemetry: (telemetry) => set({ telemetry }),
}));
