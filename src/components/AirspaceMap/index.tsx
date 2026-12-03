import { useEffect, useState } from 'react';
import MapLibreMap, { NavigationControl } from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';

import { AirspaceController } from '../../engine/airspaceController';
import { jsSimulationEngine } from '../../engine/jsEngine';
import { loadSnapshotFromUrl } from '../../data/loadSnapshot';
import { useUiStore } from '../../store/uiStore';
import { DeckOverlayBridge } from '../DeckOverlayBridge';
import {
    INITIAL_VIEW_STATE,
    MAP_STYLE,
    MAX_PITCH,
    SNAPSHOT_URL,
} from './constants';
import { AircraftDetailsPanel } from '../AirCraftDetailsPanel';

export function AirspaceMap() {
    // Lazy initializer runs once on mount; stable reference safe to pass during render
    const [controller] = useState(
        () => new AirspaceController({ engine: jsSimulationEngine })
    );

    useEffect(() => {
        let cancelled = false;
        const { setFeedState } = useUiStore.getState();

        setFeedState({
            kind: 'loading',
            source: { kind: 'snapshot', url: SNAPSHOT_URL },
        });

        void loadSnapshotFromUrl(SNAPSHOT_URL).then((result) => {
            if (cancelled) return;

            if (result.kind === 'error') {
                setFeedState({ kind: 'error', message: result.message });
                return;
            }

            controller.loadRecords(result.records);
            controller.start();
            setFeedState({
                kind: 'ready',
                aircraftCount: result.records.length,
                updatedAtMs: result.updatedAtMs,
            });
        });

        return () => {
            cancelled = true;
            controller.stop();
        };
    }, [controller]);

    return (
        <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
            <MapLibreMap
                initialViewState={INITIAL_VIEW_STATE}
                mapStyle={MAP_STYLE}
                maxPitch={MAX_PITCH}
            >
                <DeckOverlayBridge controller={controller} />
                <NavigationControl position="top-right" />
                <AircraftDetailsPanel />
            </MapLibreMap>
        </div>
    );
}
