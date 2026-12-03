import { useUiStore } from '../../store/uiStore';
import { formatAltitudeFeet, formatHeading, formatSpeedKnots } from './utils';

export function AircraftDetailsPanel() {
    const selection = useUiStore((state) => state.selection);
    const setSelection = useUiStore((state) => state.setSelection);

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
                background: 'rgba(11, 14, 20, 0.88)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                color: '#e2e8f0',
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
                            color: '#38bdf8',
                        }}
                    >
                        {meta.callsign || 'UNKNOWN'}
                    </div>
                    <div style={{ color: '#94a3b8', fontSize: 11 }}>
                        ICAO24: {meta.id.toUpperCase()}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => setSelection({ kind: 'none' })}
                    aria-label="Close aircraft details"
                    style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#94a3b8',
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
                    <dt style={{ color: '#94a3b8', fontSize: 10 }}>ALTITUDE</dt>
                    <dd style={{ margin: 0 }}>
                        {formatAltitudeFeet(telemetry.altitudeMeters)}
                    </dd>
                </div>
                <div>
                    <dt style={{ color: '#94a3b8', fontSize: 10 }}>SPEED</dt>
                    <dd style={{ margin: 0 }}>
                        {formatSpeedKnots(telemetry.velocityMps)}
                    </dd>
                </div>
                <div>
                    <dt style={{ color: '#94a3b8', fontSize: 10 }}>HEADING</dt>
                    <dd style={{ margin: 0 }}>
                        {formatHeading(telemetry.headingDeg)}
                    </dd>
                </div>
                <div>
                    <dt style={{ color: '#94a3b8', fontSize: 10 }}>POSITION</dt>
                    <dd style={{ margin: 0 }}>
                        {telemetry.latitude.toFixed(3)},{' '}
                        {telemetry.longitude.toFixed(3)}
                    </dd>
                </div>
            </dl>

            <button
                type="button"
                onClick={() =>
                    setSelection({ ...selection, isFollowing: !isFollowing })
                }
                style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: isFollowing
                        ? 'rgba(56, 189, 248, 0.2)'
                        : 'transparent',
                    color: '#e2e8f0',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    fontSize: 12,
                }}
            >
                {isFollowing
                    ? 'Following (drag map to unlock)'
                    : 'Re-center & Follow'}
            </button>
        </aside>
    );
}
