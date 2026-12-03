import { useEffect } from 'react';
import { useControl } from 'react-map-gl/maplibre';
import { MapboxOverlay } from '@deck.gl/mapbox';

import type { AirspaceController } from '../../engine/airspaceController';
import { useUiStore } from '../../store/uiStore';
import { TELEMETRY_INTERVAL_MS } from '../AirspaceMap/constants';
import { buildAirspaceLayers } from '../AirspaceMap/utils';

interface DeckOverlayBridgeProps {
    readonly controller: AirspaceController;
}

export function DeckOverlayBridge({ controller }: DeckOverlayBridgeProps) {
    const overlay = useControl<MapboxOverlay>(
        () => new MapboxOverlay({ interleaved: false })
    );

    useEffect(() => {
        let lastTelemetryMs = 0;

        // Imperative 60Hz subscription: updates WebGL directly with zero React re-renders
        const unsubscribe = controller.subscribe((frame) => {
            overlay.setProps({
                layers: buildAirspaceLayers({
                    buffers: frame.buffers,
                    generation: frame.generation,
                }),
            });

            const now = performance.now();
            if (
                now - lastTelemetryMs >= TELEMETRY_INTERVAL_MS &&
                frame.frameDeltaMs > 0
            ) {
                lastTelemetryMs = now;
                useUiStore.getState().setTelemetry({
                    fps: Math.round(1000 / frame.frameDeltaMs),
                    computeTimeMs: Number(frame.computeTimeMs.toFixed(2)),
                });
            }
        });

        return unsubscribe;
    }, [controller, overlay]);

    return null;
}
