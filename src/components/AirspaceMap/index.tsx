import { useEffect, useRef, useState } from 'react';
import MapLibreMap, { NavigationControl, type MapRef } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';

import { AirspaceController } from '../../engine/airspaceController';
import { jsSimulationEngine } from '../../engine/jsEngine';
import { LIVE_DATA_NOTE, noticeForFeedFailure } from '../../data/feeds/mode';
import {
    LIVE_POLL_INTERVAL_MS,
    LIVE_UPSTREAM_ID,
    SNAPSHOT_URL,
    STALE_AIRCRAFT_MS,
} from '../../data/feeds/constants';
import { loadLiveFeed, loadSnapshotFeed } from '../../data/feeds/client';
import { queryAround, queryFromView } from '../../data/feeds/query';
import type { AircraftQuery } from '../../data/feeds/types';
import { loadFlightRoute } from '../../data/routes/client';
import { TrackAccumulator } from '../../data/tracks/accumulator';
import { PlaybackClock } from '../MapChrome/playbackClock';
import { paperTheme } from '../MapChrome/themes';
import { useUiStore } from '../../store/uiStore';
import { DeckOverlayBridge } from '../DeckOverlayBridge';
import { FlightSearch } from '../FlightSearch';
import { LocateControl } from '../LocateControl';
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
    const feedMode = useUiStore((state) => state.feedMode);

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
        const abort = new AbortController();

        const loadDemo = async () => {
            useUiStore.getState().setFeedState({
                kind: 'loading',
                source: { kind: 'snapshot', url: SNAPSHOT_URL },
            });
            const result = await loadSnapshotFeed(abort.signal);
            if (cancelled || abort.signal.aborted) return;
            if (result.kind === 'error') {
                if (result.message !== 'aborted') {
                    useUiStore.getState().setFeedState({ kind: 'error', message: result.message });
                }
                return;
            }
            accumulator.seedSnapshot(result.records, Date.now(), mapCenter(mapRef.current));
            controller.loadRecords(result.records);
            controller.start();
            useUiStore.getState().setFeedState({
                kind: 'ready',
                aircraftCount: result.records.length,
                updatedAtMs: result.updatedAtMs,
                origin: 'snapshot',
                notice: useUiStore.getState().feedNotice,
            });
        };

        if (feedMode === 'demo') {
            void loadDemo();
            return () => {
                cancelled = true;
                abort.abort();
                controller.stop();
            };
        }

        const poll = async () => {
            if (cancelled) return;
            const result = await loadLiveFeed(queryForMap(mapRef.current), abort.signal);
            if (cancelled || abort.signal.aborted || (result.kind === 'error' && result.message === 'aborted')) {
                return;
            }
            if (result.kind === 'error') {
                useUiStore.getState().setFeedMode('demo', noticeForFeedFailure(result.message));
                return;
            }

            const now = Date.now();
            const current = useUiStore.getState().feedState;
            if (current.kind !== 'ready' || current.origin !== 'live') {
                accumulator.reset('live');
                controller.loadRecords(result.records, now);
                controller.start();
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
                notice: LIVE_DATA_NOTE,
            });
        };

        useUiStore.getState().setFeedState({
            kind: 'loading',
            source: { kind: 'live', upstream: LIVE_UPSTREAM_ID },
        });

        const run = async () => {
            await poll();
            if (cancelled || useUiStore.getState().feedMode !== 'live') return;
            timer = window.setTimeout(() => {
                void run();
            }, LIVE_POLL_INTERVAL_MS);
        };
        void run();

        return () => {
            cancelled = true;
            abort.abort();
            window.clearTimeout(timer);
            controller.stop();
        };
    }, [accumulator, controller, feedMode]);

    return (
        <div
            style={{
                width: '100vw',
                height: '100vh',
                position: 'relative',
                background: paperTheme.pageBackground,
            }}
        >
            <MapLibreMap
                ref={mapRef}
                initialViewState={INITIAL_VIEW_STATE}
                mapStyle={paperTheme.mapStyle}
                maxPitch={MAX_PITCH}
            >
                <DeckOverlayBridge
                    controller={controller}
                    accumulator={accumulator}
                    clock={clock}
                />
                <RouteLoader />
                <FlightSearch controller={controller} />
                <MapChrome clock={clock} accumulator={accumulator} />
                <LocateControl controller={controller} />
                <NavigationControl position="top-right" />
                <AircraftDetailsPanel />
            </MapLibreMap>
        </div>
    );
}

function RouteLoader() {
    const callsign = useUiStore((state) =>
        state.selection.kind === 'selected' ? state.selection.meta.callsign : null,
    );
    const feedMode = useUiStore((state) => state.feedMode);

    useEffect(() => {
        if (!callsign) {
            useUiStore.getState().setSelectedRoute({ kind: 'idle' });
            return;
        }
        if (feedMode === 'demo') {
            useUiStore.getState().setSelectedRoute({ kind: 'unknown', callsign });
            return;
        }

        const abort = new AbortController();
        useUiStore.getState().setSelectedRoute({ kind: 'loading', callsign });
        void loadFlightRoute(callsign, abort.signal).then((route) => {
            if (abort.signal.aborted) return;
            const current = useUiStore.getState().selection;
            if (current.kind !== 'selected' || current.meta.callsign !== callsign) return;
            useUiStore.getState().setSelectedRoute(route);
        });
        return () => abort.abort();
    }, [callsign, feedMode]);

    return null;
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
