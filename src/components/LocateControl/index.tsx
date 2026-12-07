import { useState, type CSSProperties } from 'react';
import { useMap } from 'react-map-gl/maplibre';
import type { AirspaceController } from '../../engine/airspaceController';
import { countAircraftInBounds, zoomForSpanNm, type ViewBounds } from '../../map/viewport';
import { paperTheme } from '../MapChrome/themes';
import { useUiStore } from '../../store/uiStore';

const LOCATE_SPAN_NM = 50;
const MIN_LOCATE_ZOOM = 3;
type LocateStatus = 'idle' | 'loading' | 'ready' | 'denied' | 'empty';

export function LocateControl({ controller }: { readonly controller: AirspaceController }) {
    const { current: mapRef } = useMap();
    const [status, setStatus] = useState<LocateStatus>('idle');
    const theme = paperTheme;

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
                useUiStore.getState().setUserLocation({ lon: longitude, lat: latitude });
                const zoom = zoomForSpanNm(latitude, LOCATE_SPAN_NM, map.getContainer().clientWidth || 1100);
                map.stop();
                map.flyTo({ center: [longitude, latitude], zoom, duration: 1200 });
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
            map.flyTo({
                zoom: Math.max(MIN_LOCATE_ZOOM, map.getZoom() - 1.4),
                duration: 650,
            });
            map.once('moveend', step);
        };
        step();
    };

    return (
        <div
            style={{
                position: 'absolute',
                right: 16,
                bottom: 24,
                zIndex: 13,
                width: 220,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                gap: 8,
            }}
        >
            {status === 'denied' ? (
                <p role="status" style={noteStyle(theme)}>
                    Location access is off.
                </p>
            ) : null}
            {status === 'empty' ? (
                <div role="status" style={noteStyle(theme)}>
                    <div>No flights nearby</div>
                    <button
                        type="button"
                        aria-label="Zoom out to find flights"
                        onClick={zoomOut}
                        style={zoomStyle(theme)}
                    >
                        Zoom out
                    </button>
                </div>
            ) : null}
            {status === 'ready' ? (
                <p role="status" style={noteStyle(theme)}>
                    Centered on your location
                </p>
            ) : null}
            <button
                type="button"
                aria-label="Locate me"
                aria-busy={status === 'loading'}
                onClick={locate}
                style={{
                    padding: '10px 14px',
                    borderRadius: 999,
                    border: `1px solid ${theme.ui.border}`,
                    background: theme.ui.panel,
                    color: theme.ui.text,
                    cursor: 'pointer',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 12,
                }}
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

function noteStyle(theme: typeof paperTheme): CSSProperties {
    return {
        margin: 0,
        padding: '8px 10px',
        borderRadius: 10,
        background: theme.ui.panel,
        border: `1px solid ${theme.ui.border}`,
        color: theme.ui.text,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: 12,
        lineHeight: 1.4,
    };
}

function zoomStyle(theme: typeof paperTheme): CSSProperties {
    return {
        marginTop: 8,
        padding: '6px 8px',
        borderRadius: 6,
        border: `1px solid ${theme.ui.border}`,
        background: theme.ui.buttonActive,
        color: theme.ui.text,
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: 12,
    };
}
