import { useEffect, useRef } from 'react';
import { useControl, useMap } from 'react-map-gl/maplibre';
import { MapboxOverlay } from '@deck.gl/mapbox';

import type { AirspaceController } from '../../engine/airspaceController';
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

interface DeckOverlayBridgeProps {
    readonly controller: AirspaceController;
}

export function DeckOverlayBridge({ controller }: DeckOverlayBridgeProps) {
    const { current: mapRef } = useMap();
    const overlay = useControl<MapboxOverlay>(
        () => new MapboxOverlay({ interleaved: false })
    );
    const flyUntilMsRef = useRef(0);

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

    // Trigger flyTo + zoom whenever follow mode engages (click or Re-center & Follow)
    useEffect(() => {
        return useUiStore.subscribe((state, prevState) => {
            if (!shouldFlyToSelection(prevState.selection, state.selection)) {
                return;
            }
            if (state.selection.kind !== 'selected') {
                return;
            }

            const map = mapRef?.getMap();
            const liveTelemetry = readAircraftTelemetry(
                controller.getBuffers(),
                state.selection.index
            );
            if (!map || !liveTelemetry) return;

            map.stop();
            flyUntilMsRef.current = performance.now() + FOLLOW_FLY_DURATION_MS;
            map.flyTo({
                center: computeFollowCenter({
                    longitude: liveTelemetry.longitude,
                    latitude: liveTelemetry.latitude,
                    altitudeMeters: liveTelemetry.altitudeMeters,
                    pitchDeg: map.getPitch(),
                    bearingDeg: map.getBearing(),
                }),
                zoom: Math.max(map.getZoom(), FOLLOW_MIN_ZOOM),
                duration: FOLLOW_FLY_DURATION_MS,
            });
        });
    }, [controller, mapRef]);

    useEffect(() => {
        let lastTelemetryMs = 0;

        const handleClickAircraft = (index: number) => {
            const meta = controller.getMetaByIndex(index);
            const telemetry = readAircraftTelemetry(
                controller.getBuffers(),
                index
            );
            if (!meta || !telemetry) return;

            useUiStore.getState().setSelection({
                kind: 'selected',
                index,
                meta,
                isFollowing: true,
                telemetry,
            });
        };

        // Imperative 60Hz subscription: move camera first, then push WebGL buffers
        const unsubscribe = controller.subscribe((frame) => {
            const now = performance.now();
            const { selection, setSelection, setTelemetry } =
                useUiStore.getState();
            const selectedIndex =
                selection.kind === 'selected' ? selection.index : undefined;
            const liveSelected =
                selectedIndex !== undefined
                    ? readAircraftTelemetry(frame.buffers, selectedIndex)
                    : null;

            const map = mapRef?.getMap();
            if (
                map &&
                liveSelected &&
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

            overlay.setProps({
                layers: buildAirspaceLayers({
                    buffers: frame.buffers,
                    selectedIndex,
                    onClickAircraft: handleClickAircraft,
                }),
            });

            if (now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
                lastTelemetryMs = now;

                if (frame.frameDeltaMs > 0) {
                    setTelemetry({
                        fps: Math.round(1000 / frame.frameDeltaMs),
                        computeTimeMs: Number(frame.computeTimeMs.toFixed(2)),
                    });
                }

                if (selection.kind === 'selected' && liveSelected) {
                    setSelection({ ...selection, telemetry: liveSelected });
                }
            }
        });

        return unsubscribe;
    }, [controller, mapRef, overlay]);

    return null;
}
