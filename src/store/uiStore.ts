import { create } from 'zustand';
import type { EngineMode, FeedState, SelectionState } from '../domain/types';
import {
    FEED_MODE_STORAGE_KEY,
    readStoredFeedMode,
    type FeedMode,
} from '../data/feeds/mode';
import type { SelectedRouteState } from '../data/routes/types';

export type ViewMode = 'live' | 'trails';

export interface TelemetryStats {
    readonly fps: number;
    readonly computeTimeMs: number;
}

export interface UserLocation {
    readonly lon: number;
    readonly lat: number;
}

interface UiState {
    readonly feedState: FeedState;
    readonly feedMode: FeedMode;
    readonly feedNotice: string | null;
    readonly engineMode: EngineMode;
    readonly selection: SelectionState;
    readonly selectedRoute: SelectedRouteState;
    readonly userLocation: UserLocation | null;
    readonly telemetry: TelemetryStats;
    readonly viewMode: ViewMode;
    setFeedState: (feedState: FeedState) => void;
    setFeedMode: (feedMode: FeedMode, feedNotice?: string | null) => void;
    setEngineMode: (engineMode: EngineMode) => void;
    setSelection: (selection: SelectionState) => void;
    setSelectedRoute: (selectedRoute: SelectedRouteState) => void;
    setUserLocation: (userLocation: UserLocation | null) => void;
    setTelemetry: (telemetry: TelemetryStats) => void;
    setViewMode: (viewMode: ViewMode) => void;
}

function initialFeedMode(): FeedMode {
    try {
        if (typeof localStorage === 'undefined') return 'live';
        return readStoredFeedMode(localStorage.getItem(FEED_MODE_STORAGE_KEY));
    } catch {
        return 'live';
    }
}

export const useUiStore = create<UiState>((set) => ({
    feedState: { kind: 'idle' },
    feedMode: initialFeedMode(),
    feedNotice: null,
    engineMode: { kind: 'js' },
    selection: { kind: 'none' },
    selectedRoute: { kind: 'idle' },
    userLocation: null,
    telemetry: { fps: 0, computeTimeMs: 0 },
    viewMode: 'live',
    setFeedState: (feedState) => set({ feedState }),
    setFeedMode: (feedMode, feedNotice = null) => {
        try {
            localStorage.setItem(FEED_MODE_STORAGE_KEY, feedMode);
        } catch {
            // Storage can be blocked; the in-memory mode still changes.
        }
        set({ feedMode, feedNotice });
    },
    setEngineMode: (engineMode) => set({ engineMode }),
    setSelection: (selection) => set({ selection }),
    setSelectedRoute: (selectedRoute) => set({ selectedRoute }),
    setUserLocation: (userLocation) => set({ userLocation }),
    setTelemetry: (telemetry) => set({ telemetry }),
    setViewMode: (viewMode) => set({ viewMode }),
}));
