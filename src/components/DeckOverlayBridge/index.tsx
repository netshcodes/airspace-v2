import { useEffect, useRef } from 'react';
import { useControl, useMap } from 'react-map-gl/maplibre';
import type { Layer } from '@deck.gl/core';
import { MapboxOverlay } from '@deck.gl/mapbox';
import { ScatterplotLayer } from '@deck.gl/layers';

import type { AirspaceController } from '../../engine/airspaceController';
import type { PlaybackClock } from '../MapChrome/playbackClock';
import { paperTheme } from '../MapChrome/themes';
import type { TrackAccumulator } from '../../data/tracks/accumulator';
import type { TripTrack } from '../../data/tracks/types';
import type { SelectedAircraftTelemetry } from '../../domain/types';
import { useUiStore } from '../../store/uiStore';
import { TELEMETRY_INTERVAL_MS } from '../AirspaceMap/constants';
import {
    FOLLOW_FLY_DURATION_MS,
    FOLLOW_MIN_ZOOM,
} from '../../engine/constants';
import {
    buildAirspaceLayers,
    computeFollowCenter,
    readAircraftTelemetry,
    shouldFlyToSelection,
} from '../AirspaceMap/utils';
import { buildTrailLayer } from '../AirspaceMap/trails';
import { buildSelectedPathLayers } from '../AirspaceMap/selectedPath';

interface DeckOverlayBridgeProps {
    readonly controller: AirspaceController;
    readonly accumulator: TrackAccumulator;
    readonly clock: PlaybackClock;
}

const LIVE_EDGE_SECONDS = 1.5;

export function DeckOverlayBridge({
    controller,
    accumulator,
    clock,
}: DeckOverlayBridgeProps) {
    const { current: mapRef } = useMap();
    const overlay = useControl<MapboxOverlay>(
        () => new MapboxOverlay({ interleaved: false }),
    );
    const flyUntilMsRef = useRef(0);
    const tripsVersionRef = useRef(-1);
    const tripsDataRef = useRef<readonly TripTrack[]>([]);

    useEffect(() => {
        const map = mapRef?.getMap();
        if (!map) return;

        const handleDragStart = () => {
            flyUntilMsRef.current = 0;
            const { selection, setSelection } = useUiStore.getState();
            if (selection.kind === 'selected' && selection.isFollowing) {
                setSelection({ ...selection, isFollowing: false });
            }
        };

        map.on('dragstart', handleDragStart);
        return () => {
            map.off('dragstart', handleDragStart);
        };
    }, [mapRef]);

    useEffect(() => {
        return useUiStore.subscribe((state, prevState) => {
            if (!shouldFlyToSelection(prevState.selection, state.selection)) {
                return;
            }
            if (state.selection.kind !== 'selected') return;

            const map = mapRef?.getMap();
            const index = controller.getIndexByIcao(state.selection.meta.id);
            const liveTelemetry =
                index === undefined
                    ? null
                    : readAircraftTelemetry(controller.getBuffers(), index);
            if (!map || !liveTelemetry) return;

            const duration = motionDuration(FOLLOW_FLY_DURATION_MS);
            map.stop();
            flyUntilMsRef.current = performance.now() + duration;
            map.flyTo({
                center: computeFollowCenter({
                    longitude: liveTelemetry.longitude,
                    latitude: liveTelemetry.latitude,
                    altitudeMeters: liveTelemetry.altitudeMeters,
                    pitchDeg: map.getPitch(),
                    bearingDeg: map.getBearing(),
                }),
                zoom: Math.max(map.getZoom(), FOLLOW_MIN_ZOOM),
                duration,
            });
        });
    }, [controller, mapRef]);

    useEffect(() => {
        let lastTelemetryMs = 0;
        const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        let reduceMotion = motionQuery.matches;
        const onMotionChange = () => {
            reduceMotion = motionQuery.matches;
        };
        motionQuery.addEventListener('change', onMotionChange);

        const handleClickAircraft = (index: number) => {
            const meta = controller.getMetaByIndex(index);
            const telemetry = readAircraftTelemetry(controller.getBuffers(), index);
            if (!meta || !telemetry) return;

            useUiStore.getState().setSelection({
                kind: 'selected',
                index,
                meta,
                isFollowing: useUiStore.getState().viewMode === 'live',
                telemetry: withVerticalRate(controller, index, telemetry),
            });
        };

        const handleClickTrack = (track: TripTrack) => {
            const index = controller.getIndexByIcao(track.icao24);
            const meta = controller.getMetaByIndex(index ?? -1) ?? {
                id: track.icao24,
                callsign: track.callsign,
            };
            const base =
                index === undefined
                    ? telemetryFromTrack(track)
                    : readAircraftTelemetry(controller.getBuffers(), index);
            if (!base) return;
            const telemetry =
                index === undefined ? base : withVerticalRate(controller, index, base);

            useUiStore.getState().setSelection({
                kind: 'selected',
                index: index ?? -1,
                meta,
                isFollowing: false,
                telemetry,
            });
        };

        const unsubscribe = controller.subscribe((frame) => {
            const now = performance.now();
            const wallMs = Date.now();
            const {
                selection,
                setSelection,
                setTelemetry,
                viewMode,
                selectedRoute,
                userLocation,
            } = useUiStore.getState();
            const theme = paperTheme;
            const resolvedIndex =
                selection.kind === 'selected'
                    ? controller.getIndexByIcao(selection.meta.id)
                    : undefined;
            const liveSelected =
                resolvedIndex !== undefined
                    ? readAircraftTelemetry(frame.buffers, resolvedIndex)
                    : null;

            const map = mapRef?.getMap();
            if (map && window.__airspaceProbe) {
                const center = map.getCenter();
                window.__airspaceCenter = { lon: center.lng, lat: center.lat };
            }
            if (
                map &&
                liveSelected &&
                viewMode === 'live' &&
                selection.kind === 'selected' &&
                selection.isFollowing &&
                now >= flyUntilMsRef.current &&
                !map.isZooming() &&
                !map.isRotating()
            ) {
                map.jumpTo({
                    center: computeFollowCenter({
                        longitude: liveSelected.longitude,
                        latitude: liveSelected.latitude,
                        altitudeMeters: liveSelected.altitudeMeters,
                        pitchDeg: map.getPitch(),
                        bearingDeg: map.getBearing(),
                    }),
                });
            }

            if (accumulator.getVersion() !== tripsVersionRef.current) {
                tripsVersionRef.current = accumulator.getVersion();
                tripsDataRef.current = accumulator.getTripTracks();
            }

            const timeline = accumulator.getTimeline();
            const liveSec = timeline
                ? Math.max(0, (wallMs - timeline.epochMs) / 1000)
                : 0;
            const playhead = timeline
                ? clock.readTime(
                      wallMs,
                      timeline.epochMs,
                      Math.max(timeline.endSec, liveSec),
                  )
                : 0;
            const atLiveEdge = !timeline || liveSec - playhead < LIVE_EDGE_SECONDS;
            const showIcons = viewMode === 'live' || atLiveEdge;

            const handleHoverAircraft = (hovering: boolean) => {
                const canvas = map?.getCanvas();
                if (canvas) canvas.style.cursor = hovering ? 'pointer' : '';
            };

            const routeForSelection =
                selection.kind === 'selected' &&
                (selectedRoute.kind === 'known' || selectedRoute.kind === 'unknown') &&
                selectedRoute.callsign === selection.meta.callsign
                    ? selectedRoute
                    : null;
            const recorded =
                selection.kind === 'selected'
                    ? accumulator.getTrackPath(selection.meta.id)
                    : [];

            const layers: Layer[] = [
                ...buildSelectedPathLayers({
                    route: routeForSelection,
                    recorded,
                    current: liveSelected
                        ? {
                              lon: liveSelected.longitude,
                              lat: liveSelected.latitude,
                              alt: liveSelected.altitudeMeters,
                          }
                        : null,
                }),
            ];
            if (userLocation) {
                layers.push(
                    new ScatterplotLayer({
                        id: 'user-location',
                        data: [userLocation],
                        getPosition: (point) => [point.lon, point.lat, 0],
                        getFillColor: [12, 74, 110, 220],
                        getLineColor: [16, 24, 32, 200],
                        stroked: true,
                        filled: true,
                        radiusUnits: 'pixels',
                        getRadius: 8,
                        lineWidthMinPixels: 2,
                        pickable: false,
                    }),
                );
            }
            if (viewMode === 'trails') {
                layers.push(
                    buildTrailLayer({
                        tracks: tripsDataRef.current,
                        currentTime: playhead,
                        theme,
                        onClickTrack: handleClickTrack,
                    }),
                );
            }
            if (showIcons) {
                layers.push(
                    ...buildAirspaceLayers({
                        buffers: frame.buffers,
                        headingRevision: controller.getHeadingRevision(),
                        iconColor: theme.iconColor,
                        selectedIndex: resolvedIndex,
                        onClickAircraft: handleClickAircraft,
                        onHoverAircraft: handleHoverAircraft,
                        ringScale:
                            reduceMotion || resolvedIndex === undefined
                                ? 1
                                : 1 + 0.07 * Math.sin(now / 480),
                    }),
                );
            }

            overlay.setProps({ layers });

            if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
                lastTelemetryMs = now;

                if (frame.frameDeltaMs > 0) {
                    setTelemetry({
                        fps: Math.round(1000 / frame.frameDeltaMs),
                        computeTimeMs: Number(frame.computeTimeMs.toFixed(2)),
                    });
                }

                if (
                    selection.kind === 'selected' &&
                    liveSelected &&
                    resolvedIndex !== undefined
                ) {
                    setSelection({
                        ...selection,
                        telemetry: withVerticalRate(controller, resolvedIndex, liveSelected),
                    });
                } else if (
                    selection.kind === 'selected' &&
                    resolvedIndex === undefined &&
                    viewMode === 'live'
                ) {
                    setSelection({ kind: 'none' });
                }
            }
        });

        return () => {
            motionQuery.removeEventListener('change', onMotionChange);
            unsubscribe();
        };
    }, [accumulator, clock, controller, mapRef, overlay]);

    return null;
}

function telemetryFromTrack(track: TripTrack): SelectedAircraftTelemetry | null {
    const last = track.path[track.path.length - 1];
    if (!last) return null;
    return {
        longitude: last[0] ?? 0,
        latitude: last[1] ?? 0,
        altitudeMeters: last[2] ?? 0,
        velocityMps: 0,
        headingDeg: 0,
        verticalRateMps: null,
    };
}

function withVerticalRate(
    controller: AirspaceController,
    index: number,
    telemetry: SelectedAircraftTelemetry,
): SelectedAircraftTelemetry {
    return {
        ...telemetry,
        verticalRateMps: controller.getVerticalRate(index),
    };
}

function motionDuration(ms: number): number {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms;
}

declare global {
    interface Window {
        __airspaceProbe?: boolean;
        __airspaceCenter?: { lon: number; lat: number };
    }
}
