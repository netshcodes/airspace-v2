import { useEffect, useRef, useState } from 'react';
import MapLibreMap, { NavigationControl, type MapRef } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';

import { AirspaceController } from '../../engine/airspaceController';
import { jsSimulationEngine } from '../../engine/jsEngine';
import {
    LIVE_FAILURES_BEFORE_FALLBACK,
    LIVE_POLL_INTERVAL_MS,
    LIVE_UPSTREAM_ID,
    SNAPSHOT_RETRY_MS,
    STALE_AIRCRAFT_MS,
} from '../../data/feeds/constants';
import { loadLiveFeed, loadSnapshotFeed } from '../../data/feeds/client';
import { queryAround, queryFromView } from '../../data/feeds/query';
import type { AircraftQuery } from '../../data/feeds/types';
import { TrackAccumulator } from '../../data/tracks/accumulator';
import { PlaybackClock } from '../MapChrome/playbackClock';
import { THEMES } from '../MapChrome/themes';
import { useUiStore } from '../../store/uiStore';
import { DeckOverlayBridge } from '../DeckOverlayBridge';
import { MapChrome } from '../MapChrome';
import { INITIAL_VIEW_STATE, MAX_PITCH } from './constants';
import { AircraftDetailsPanel } from '../AirCraftDetailsPanel';

export function AirspaceMap() {
    const [controller] = useState(
        () => new AirspaceController({ engine: jsSimulationEngine }),
    );
    const [accumulator] = useState(() => new TrackAccumulator());
    const [clock] = useState(() => new PlaybackClock());
    const mapRef = useRef<MapRef | null>(null);

    useEffect(() => {
        return controller.subscribe((frame) => {
            accumulator.sample(
                frame.buffers,
                (index) => controller.getMetaByIndex(index),
                Date.now(),
            );
        });
    }, [accumulator, controller]);

    useEffect(() => {
        let cancelled = false;
        let timer = 0;
        let failures = 0;
        let mode: 'pending' | 'live' | 'snapshot' = 'pending';
        const abort = new AbortController();

        const showSnapshot = async (reason: string) => {
            const result = await loadSnapshotFeed(abort.signal);
            if (cancelled || abort.signal.aborted || result.kind === 'error') {
                if (!cancelled && result.kind === 'error' && result.message !== 'aborted') {
                    useUiStore.getState().setFeedState({
                        kind: 'error',
                        message: result.message,
                    });
                }
                return;
            }

            const center = mapCenter(mapRef.current);
            accumulator.seedSnapshot(result.records, Date.now(), center);
            controller.loadRecords(result.records);
            controller.start();
            mode = 'snapshot';
            failures = 0;
            useUiStore.getState().setFeedState({
                kind: 'ready',
                aircraftCount: result.records.length,
                updatedAtMs: result.updatedAtMs,
                origin: 'snapshot',
                notice: `Live feed unavailable (${reason}). Showing the offline snapshot.`,
            });
        };

        const poll = async () => {
            if (cancelled) return;
            const result = await loadLiveFeed(queryForMap(mapRef.current), abort.signal);
            if (cancelled || abort.signal.aborted || result.kind === 'error' && result.message === 'aborted') {
                return;
            }
            if (result.kind === 'error') {
                failures += 1;
                if (mode === 'live' && failures < LIVE_FAILURES_BEFORE_FALLBACK) {
                    const current = useUiStore.getState().feedState;
                    if (current.kind === 'ready') {
                        useUiStore.getState().setFeedState({
                            ...current,
                            notice: 'Live update failed. Holding the last positions.',
                        });
                    }
                    return;
                }
                if (mode === 'snapshot') return;
                await showSnapshot(result.message);
                return;
            }

            failures = 0;
            const now = Date.now();
            if (mode !== 'live') {
                accumulator.reset('live');
                controller.loadRecords(result.records, now);
                controller.start();
                mode = 'live';
            } else {
                controller.reconcileRecords(result.records, now, {
                    staleAfterMs: STALE_AIRCRAFT_MS,
                    fallbackWindowMs: LIVE_POLL_INTERVAL_MS,
                });
            }
            useUiStore.getState().setFeedState({
                kind: 'ready',
                aircraftCount: result.records.length,
                updatedAtMs: result.updatedAtMs,
                origin: 'live',
                notice: null,
            });
        };

        useUiStore.getState().setFeedState({
            kind: 'loading',
            source: { kind: 'live', upstream: LIVE_UPSTREAM_ID },
        });

        const run = async () => {
            await poll();
            if (cancelled) return;
            const delay = mode === 'snapshot' ? SNAPSHOT_RETRY_MS : LIVE_POLL_INTERVAL_MS;
            timer = window.setTimeout(() => {
                void run();
            }, delay);
        };
        void run();

        return () => {
            cancelled = true;
            abort.abort();
            window.clearTimeout(timer);
            controller.stop();
        };
    }, [accumulator, controller]);

    return (
        <ThemedMap
            mapRef={mapRef}
            controller={controller}
            accumulator={accumulator}
            clock={clock}
        />
    );
}

function ThemedMap({
    mapRef,
    controller,
    accumulator,
    clock,
}: {
    readonly mapRef: { current: MapRef | null };
    readonly controller: AirspaceController;
    readonly accumulator: TrackAccumulator;
    readonly clock: PlaybackClock;
}) {
    const themeId = useUiStore((state) => state.themeId);
    const theme = THEMES[themeId];

    return (
        <div
            style={{
                width: '100vw',
                height: '100vh',
                position: 'relative',
                background: theme.pageBackground,
            }}
        >
            <MapLibreMap
                ref={mapRef}
                initialViewState={INITIAL_VIEW_STATE}
                mapStyle={theme.mapStyle}
                maxPitch={MAX_PITCH}
            >
                <DeckOverlayBridge
                    controller={controller}
                    accumulator={accumulator}
                    clock={clock}
                />
                <MapChrome clock={clock} accumulator={accumulator} />
                <NavigationControl position="top-right" />
                <AircraftDetailsPanel />
            </MapLibreMap>
        </div>
    );
}

function queryForMap(map: MapRef | null): AircraftQuery {
    const fallback = queryAround(
        INITIAL_VIEW_STATE.latitude,
        INITIAL_VIEW_STATE.longitude,
        1.5,
    );
    if (!map) return fallback;
    try {
        const bounds = map.getBounds();
        if (!bounds) return fallback;
        const center = map.getCenter();
        return queryFromView({
            south: bounds.getSouth(),
            west: bounds.getWest(),
            north: bounds.getNorth(),
            east: bounds.getEast(),
            centerLatitude: center.lat,
            centerLongitude: center.lng,
        });
    } catch {
        return fallback;
    }
}

function mapCenter(map: MapRef | null): { lon: number; lat: number } {
    if (!map) {
        return {
            lon: INITIAL_VIEW_STATE.longitude,
            lat: INITIAL_VIEW_STATE.latitude,
        };
    }
    try {
        const center = map.getCenter();
        return { lon: center.lng, lat: center.lat };
    } catch {
        return {
            lon: INITIAL_VIEW_STATE.longitude,
            lat: INITIAL_VIEW_STATE.latitude,
        };
    }
}
