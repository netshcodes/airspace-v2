import { paperTheme } from '../MapChrome/themes';
import { useUiStore } from '../../store/uiStore';
import { formatAltitudeFeet, formatHeading, formatSpeedKnots } from './utils';
import type { SelectedRouteState } from '../../data/routes/types';

function routeLabel(route: SelectedRouteState, callsign: string): string {
    if (route.kind === 'loading' && route.callsign === callsign) return 'Looking up route…';
    if (route.kind === 'unknown' && route.callsign === callsign) return 'Route unknown';
    if (route.kind === 'known' && route.callsign === callsign) {
        const from = route.origin.iata ?? route.origin.icao;
        const to = route.destination.iata ?? route.destination.icao;
        return `${from} → ${to}`;
    }
    return 'Route unknown';
}

export function AircraftDetailsPanel() {
    const selection = useUiStore((state) => state.selection);
    const setSelection = useUiStore((state) => state.setSelection);
    const viewMode = useUiStore((state) => state.viewMode);
    const selectedRoute = useUiStore((state) => state.selectedRoute);
    const theme = paperTheme;

    if (selection.kind === 'none') {
        return null;
    }

    const { meta, isFollowing, telemetry } = selection;

    return (
        <aside
            style={{
                position: 'absolute',
                bottom: 24,
                left: 24,
                width: 260,
                padding: 16,
                borderRadius: 10,
                background: theme.ui.panel,
                border: `1px solid ${theme.ui.border}`,
                color: theme.ui.text,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 12,
                backdropFilter: 'blur(8px)',
                zIndex: 10,
            }}
        >
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                }}
            >
                <div>
                    <div
                        style={{
                            fontSize: 16,
                            fontWeight: 700,
                            color: theme.ui.accent,
                        }}
                    >
                        {meta.callsign || 'UNKNOWN'}
                    </div>
                    <div style={{ color: theme.ui.muted, fontSize: 11 }}>
                        ICAO24: {meta.id.toUpperCase()}
                    </div>
                    <div style={{ color: theme.ui.text, fontSize: 11, marginTop: 4 }}>
                        {routeLabel(selectedRoute, meta.callsign)}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setSelection({ kind: 'none' })}
                    aria-label="Close aircraft details"
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: theme.ui.muted,
                        cursor: 'pointer',
                        fontSize: 16,
                    }}
                >
                    ×
                </button>
            </div>

            <dl
                style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '8px 12px',
                    margin: '14px 0',
                }}
            >
                <div>
                    <dt style={{ color: theme.ui.muted, fontSize: 10 }}>ALTITUDE</dt>
                    <dd style={{ margin: 0 }}>
                        {formatAltitudeFeet(telemetry.altitudeMeters)}
                    </dd>
                </div>
                <div>
                    <dt style={{ color: theme.ui.muted, fontSize: 10 }}>SPEED</dt>
                    <dd style={{ margin: 0 }}>
                        {formatSpeedKnots(telemetry.velocityMps)}
                    </dd>
                </div>
                <div>
                    <dt style={{ color: theme.ui.muted, fontSize: 10 }}>HEADING</dt>
                    <dd style={{ margin: 0 }}>
                        {formatHeading(telemetry.headingDeg)}
                    </dd>
                </div>
                <div>
                    <dt style={{ color: theme.ui.muted, fontSize: 10 }}>POSITION</dt>
                    <dd style={{ margin: 0 }}>
                        {telemetry.latitude.toFixed(3)},{' '}
                        {telemetry.longitude.toFixed(3)}
                    </dd>
                </div>
            </dl>

            {viewMode === 'live' ? (
                <button
                    type="button"
                    onClick={() =>
                        setSelection({ ...selection, isFollowing: !isFollowing })
                    }
                    style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: `1px solid ${theme.ui.border}`,
                        background: isFollowing ? theme.ui.buttonActive : 'transparent',
                        color: theme.ui.text,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        fontSize: 12,
                    }}
                >
                    {isFollowing
                        ? 'Following (drag map to unlock)'
                        : 'Re-center & Follow'}
                </button>
            ) : null}
        </aside>
    );
}
