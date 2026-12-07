import { useEffect, useRef, useState } from 'react';
import { airlineName } from '../../search/airlines';
import { routeProgress } from '../../data/routes/geometry';
import type { SelectedRouteState } from '../../data/routes/types';
import type { SelectionState } from '../../domain/types';
import { useUiStore } from '../../store/uiStore';
import { MPS_TO_FPM } from './constants';
import { altitudeFeet, formatHeading, speedKnots } from './utils';

export function AircraftDetailsPanel() {
    const selection = useUiStore((state) => state.selection);
    const setSelection = useUiStore((state) => state.setSelection);
    const selectedRoute = useUiStore((state) => state.selectedRoute);
    const feedMode = useUiStore((state) => state.feedMode);
    const open = selection.kind === 'selected';
    const [retained, setRetained] = useState<Extract<SelectionState, { kind: 'selected' }> | null>(
        null,
    );
    if (selection.kind === 'selected' && retained !== selection) {
        setRetained(selection);
    }
    const shown = selection.kind === 'selected' ? selection : retained;

    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            if (event.target instanceof HTMLInputElement) return;
            setSelection({ kind: 'none' });
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, setSelection]);

    const meta = shown?.meta ?? null;
    const telemetry = shown?.telemetry ?? null;
    const isFollowing = shown?.isFollowing ?? false;
    const viewMode = useUiStore((state) => state.viewMode);
    const route = routeEnds(selectedRoute, meta?.callsign ?? '');
    const progress =
        route && telemetry
            ? routeProgress(route.origin, route.destination, {
                  lon: telemetry.longitude,
                  lat: telemetry.latitude,
              })
            : 0;

    return (
        <aside
            className="hud-dock hud-panel bracket"
            data-open={open ? 'true' : 'false'}
            aria-label="Flight details"
            aria-hidden={!open}
            inert={!open}
        >
            <span className="bracket-tr" />
            <span className="bracket-bl" />
            {meta && telemetry ? (
                <>
                    <div className="hud-dock-head">
                        <div>
                            <p className="hud-callsign">{meta.callsign || 'UNKNOWN'}</p>
                            <p className="hud-airline">{airlineName(meta.callsign)}</p>
                        </div>
                        <button
                            type="button"
                            className="hud-close"
                            aria-label="Close aircraft details"
                            onClick={() => setSelection({ kind: 'none' })}
                        >
                            ×
                        </button>
                    </div>
                    <span className="hud-chip">{feedMode === 'live' ? 'Live' : 'Demo'}</span>
                    <dl className="hud-grid">
                        <div>
                            <dt>Altitude</dt>
                            <dd>
                                <TickNumber value={altitudeFeet(telemetry.altitudeMeters)} suffix=" ft" />
                            </dd>
                        </div>
                        <div>
                            <dt>Ground speed</dt>
                            <dd>
                                <TickNumber value={speedKnots(telemetry.velocityMps)} suffix=" kt" />
                            </dd>
                        </div>
                        <div>
                            <dt>Heading</dt>
                            <dd>{formatHeading(telemetry.headingDeg)}</dd>
                        </div>
                        <div>
                            <dt>Vertical rate</dt>
                            <dd>
                                {telemetry.verticalRateMps === null ? (
                                    '—'
                                ) : (
                                    <TickNumber
                                        value={telemetry.verticalRateMps * MPS_TO_FPM}
                                        suffix=" fpm"
                                        signed
                                    />
                                )}
                            </dd>
                        </div>
                    </dl>
                    <div>
                        <div className="hud-route">
                            {route ? (
                                <>
                                    <span>{route.origin.iata ?? route.origin.icao}</span>
                                    <span>{route.destination.iata ?? route.destination.icao}</span>
                                </>
                            ) : (
                                <span>Route unknown</span>
                            )}
                        </div>
                        {route ? (
                            <div className="hud-track" aria-hidden="true">
                                <span style={{ transform: `scaleX(${progress})` }} />
                            </div>
                        ) : null}
                    </div>
                    {viewMode === 'live' && shown ? (
                        <button
                            type="button"
                            className="hud-btn hud-follow"
                            aria-pressed={isFollowing}
                            onClick={() =>
                                setSelection({ ...shown, isFollowing: !isFollowing })
                            }
                        >
                            {isFollowing ? 'Following' : 'Re-center'}
                        </button>
                    ) : null}
                </>
            ) : null}
        </aside>
    );
}

function routeEnds(route: SelectedRouteState, callsign: string) {
    if (route.kind === 'known' && route.callsign === callsign) {
        return { origin: route.origin, destination: route.destination };
    }
    return null;
}

function TickNumber({
    value,
    suffix,
    signed = false,
}: {
    readonly value: number;
    readonly suffix: string;
    readonly signed?: boolean;
}) {
    const ref = useRef<HTMLSpanElement>(null);
    const displayed = useRef(value);

    useEffect(() => {
        const node = ref.current;
        if (!node) return;
        const start = displayed.current;
        const end = value;
        const paint = (next: number) => {
            displayed.current = next;
            const rounded = Math.round(next);
            const sign = signed && rounded > 0 ? '+' : '';
            node.textContent = `${sign}${rounded.toLocaleString()}${suffix}`;
        };
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce || start === end) {
            paint(end);
            return;
        }
        const started = performance.now();
        let frame = 0;
        const step = (now: number) => {
            const t = Math.min(1, (now - started) / 220);
            const eased = 1 - (1 - t) ** 3;
            paint(start + (end - start) * eased);
            if (t < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
    }, [signed, suffix, value]);

    const rounded = Math.round(value);
    const sign = signed && rounded > 0 ? '+' : '';
    return (
        <span ref={ref}>
            {sign}
            {rounded.toLocaleString()}
            {suffix}
        </span>
    );
}
