import { useState } from 'react';
import { useMap } from 'react-map-gl/maplibre';
import type { AirspaceController } from '../../engine/airspaceController';
import { countAircraftInBounds, zoomForSpanNm, type ViewBounds } from '../../map/viewport';
import { useUiStore } from '../../store/uiStore';

const LOCATE_SPAN_NM = 50;
const MIN_LOCATE_ZOOM = 3;
type LocateStatus = 'idle' | 'loading' | 'ready' | 'denied' | 'empty';

export function LocateControl({ controller }: { readonly controller: AirspaceController }) {
    const { current: mapRef } = useMap();
    const [status, setStatus] = useState<LocateStatus>('idle');

    const locate = () => {
        const map = mapRef?.getMap();
        if (!map || !navigator.geolocation) {
            setStatus('denied');
            return;
        }
        setStatus('loading');
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const latitude = position.coords.latitude;
                const longitude = position.coords.longitude;
                useUiStore.getState().setSelection({ kind: 'none' });
                useUiStore.getState().setUserLocation({ lon: longitude, lat: latitude });
                const zoom = zoomForSpanNm(latitude, LOCATE_SPAN_NM, map.getContainer().clientWidth || 1100);
                const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                map.stop();
                map.flyTo({
                    center: [longitude, latitude],
                    zoom,
                    duration: reduce ? 0 : 700,
                });
                map.once('moveend', () => {
                    setStatus(aircraftHere(map, controller) ? 'ready' : 'empty');
                });
            },
            () => setStatus('denied'),
            { enableHighAccuracy: false, timeout: 12_000, maximumAge: 60_000 },
        );
    };

    const zoomOut = () => {
        const map = mapRef?.getMap();
        if (!map) return;
        const step = () => {
            if (aircraftHere(map, controller)) {
                setStatus('ready');
                return;
            }
            if (map.getZoom() <= MIN_LOCATE_ZOOM + 0.05) {
                setStatus('empty');
                return;
            }
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            map.flyTo({
                zoom: Math.max(MIN_LOCATE_ZOOM, map.getZoom() - 1.4),
                duration: reduce ? 0 : 500,
            });
            map.once('moveend', step);
        };
        step();
    };

    return (
        <div className="hud hud-locate" onPointerDown={(event) => event.stopPropagation()}>
            {status === 'denied' ? (
                <p role="status" className="hud-note bracket">
                    Location access is off.
                </p>
            ) : null}
            {status === 'empty' ? (
                <div role="status" className="hud-note bracket">
                    <div>No flights nearby</div>
                    <button
                        type="button"
                        className="hud-btn"
                        aria-label="Zoom out to find flights"
                        onClick={zoomOut}
                    >
                        Zoom out
                    </button>
                </div>
            ) : null}
            {status === 'ready' ? (
                <p role="status" className="hud-note bracket">
                    Centered on your location
                </p>
            ) : null}
            <button
                type="button"
                className="hud-btn bracket"
                aria-label="Locate me"
                aria-busy={status === 'loading'}
                onClick={locate}
            >
                {status === 'loading' ? 'Locating…' : 'Locate me'}
            </button>
        </div>
    );
}

function aircraftHere(
    map: {
        getBounds(): {
            getWest(): number;
            getSouth(): number;
            getEast(): number;
            getNorth(): number;
        } | null;
    },
    controller: AirspaceController,
): boolean {
    const bounds = map.getBounds();
    if (!bounds) return false;
    const box: ViewBounds = {
        west: bounds.getWest(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        north: bounds.getNorth(),
    };
    return countAircraftInBounds(controller.getBuffers(), box) > 0;
}

