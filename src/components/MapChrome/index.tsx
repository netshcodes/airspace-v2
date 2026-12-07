import { useEffect, useRef, useState } from 'react';
import { useMap } from 'react-map-gl/maplibre';

import type { TrackAccumulator } from '../../data/tracks/accumulator';
import type { FeedState } from '../../domain/types';
import { useUiStore } from '../../store/uiStore';
import { formatTimeline, type PlaybackClock } from './playbackClock';
import { listThemePaints, THEME_IDS, THEMES, type ThemeId } from './themes';

interface MapChromeProps {
    readonly clock: PlaybackClock;
    readonly accumulator: TrackAccumulator;
}

export function MapChrome({ clock, accumulator }: MapChromeProps) {
    const viewMode = useUiStore((state) => state.viewMode);
    const themeId = useUiStore((state) => state.themeId);
    const feedState = useUiStore((state) => state.feedState);
    const setViewMode = useUiStore((state) => state.setViewMode);
    const setThemeId = useUiStore((state) => state.setThemeId);
    const theme = THEMES[themeId];
    const [playhead, setPlayhead] = useState(0);
    const [latestSec, setLatestSec] = useState(0);

    useEffect(() => {
        if (viewMode !== 'trails') return;
        const tick = () => {
            const timeline = accumulator.getTimeline();
            const nowMs = Date.now();
            const liveSec = timeline ? Math.max(0, (nowMs - timeline.epochMs) / 1000) : 0;
            const latest = timeline ? Math.max(timeline.endSec, liveSec) : 0;
            const nextPlayhead = timeline
                ? clock.previewTime(nowMs, timeline.epochMs, latest)
                : 0;
            setLatestSec(latest);
            setPlayhead(nextPlayhead);
        };
        tick();
        const id = window.setInterval(tick, 100);
        return () => window.clearInterval(id);
    }, [accumulator, clock, viewMode]);

    return (
        <>
            <ThemePaint />
            <section
                aria-label="Airspace controls"
                onPointerDown={(event) => event.stopPropagation()}
                style={{
                    position: 'absolute',
                    top: 16,
                    left: 16,
                    width: 320,
                    maxWidth: 'calc(100vw - 32px)',
                    padding: 14,
                    borderRadius: 12,
                    background: theme.ui.panel,
                    border: `1px solid ${theme.ui.border}`,
                    color: theme.ui.text,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 12,
                    backdropFilter: 'blur(8px)',
                    zIndex: 12,
                }}
            >
                <div style={{ fontSize: 11, letterSpacing: '0.14em', color: theme.ui.muted }}>
                    AIRSPACE
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <Toggle
                        label="Live"
                        pressed={viewMode === 'live'}
                        theme={theme}
                        onClick={() => setViewMode('live')}
                    />
                    <Toggle
                        label="Trails"
                        pressed={viewMode === 'trails'}
                        theme={theme}
                        onClick={() => setViewMode('trails')}
                    />
                </div>
                <div
                    role="group"
                    aria-label="Map theme"
                    style={{ display: 'flex', gap: 8, marginTop: 8 }}
                >
                    {THEME_IDS.map((id) => (
                        <Toggle
                            key={id}
                            label={THEMES[id].label}
                            pressed={themeId === id}
                            theme={theme}
                            onClick={() => setThemeId(id)}
                        />
                    ))}
                </div>
                <p role="status" style={{ margin: '12px 0 0', lineHeight: 1.4 }}>
                    {feedLabel(feedState)}
                </p>
                <p style={{ margin: '4px 0 0', color: theme.ui.muted, fontSize: 11 }}>
                    {attribution(feedState)}
                    {feedState.kind === 'ready'
                        ? ` · ${formatClock(feedState.updatedAtMs)}`
                        : ''}
                </p>
                {feedState.kind === 'ready' && feedState.notice ? (
                    <p style={{ margin: '8px 0 0', color: theme.ui.accent, lineHeight: 1.4 }}>
                        {feedState.notice}
                    </p>
                ) : null}
                {viewMode === 'trails' ? (
                    <TrailScrubber
                        clock={clock}
                        accumulator={accumulator}
                        playhead={playhead}
                        latestSec={latestSec}
                        theme={theme}
                    />
                ) : null}
            </section>
        </>
    );
}

function ThemePaint() {
    const themeId = useUiStore((state) => state.themeId);
    const { current } = useMap();
    const previous = useRef<ThemeId>(themeId);

    useEffect(() => {
        const map = current?.getMap();
        if (!map) return;
        const theme = THEMES[themeId];
        document.body.style.background = theme.pageBackground;

        let cancelled = false;
        const apply = () => {
            if (cancelled) return;
            const layers = map.getStyle()?.layers ?? [];
            for (const paint of listThemePaints(themeId, layers)) {
                if (!map.getLayer(paint.layerId)) continue;
                if (paint.prop === 'background-color') {
                    map.setPaintProperty(paint.layerId, 'background-color', paint.value);
                } else if (paint.prop === 'fill-color') {
                    map.setPaintProperty(paint.layerId, 'fill-color', paint.value);
                } else {
                    map.setPaintProperty(paint.layerId, 'line-color', paint.value);
                }
            }
        };

        const leavingBlueprint = previous.current === 'blueprint' && themeId === 'neon';
        previous.current = themeId;
        map.on('style.load', apply);
        if (leavingBlueprint) {
            map.setStyle(theme.mapStyle, { diff: false });
        } else if (map.isStyleLoaded()) {
            apply();
        }

        return () => {
            cancelled = true;
            map.off('style.load', apply);
        };
    }, [current, themeId]);

    return null;
}

function TrailScrubber({
    clock,
    accumulator,
    playhead,
    latestSec,
    theme,
}: {
    readonly clock: PlaybackClock;
    readonly accumulator: TrackAccumulator;
    readonly playhead: number;
    readonly latestSec: number;
    readonly theme: (typeof THEMES)[ThemeId];
}) {
    const [dragValue, setDragValue] = useState<number | null>(null);
    const [, bump] = useState(0);
    const timeline = accumulator.getTimeline();
    const shown = dragValue ?? playhead;
    const followLive = clock.isFollowLive();

    if (!timeline) {
        return (
            <p style={{ margin: '12px 0 0', color: theme.ui.muted, lineHeight: 1.45 }}>
                Trails appear as aircraft move. This browser session keeps about 20
                minutes of history.
            </p>
        );
    }

    return (
        <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span>{formatTimeline(shown)}</span>
                <span style={{ color: theme.ui.muted }}>{formatTimeline(latestSec)}</span>
            </div>
            <input
                type="range"
                aria-label="Trail time"
                min={0}
                max={Math.max(latestSec, 0.001)}
                step={0.1}
                value={Math.min(shown, Math.max(latestSec, 0.001))}
                onPointerDown={() => setDragValue(playhead)}
                onInput={(event) => {
                    const next = Number(event.currentTarget.value);
                    setDragValue(next);
                    clock.scrub(next);
                }}
                onPointerUp={() => setDragValue(null)}
                onBlur={() => setDragValue(null)}
                style={{ width: '100%', accentColor: theme.ui.accent, margin: '8px 0' }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
                {followLive ? (
                    <Toggle
                        label="Pause"
                        pressed={false}
                        theme={theme}
                        onClick={() => {
                            clock.hold(Date.now(), timeline.epochMs);
                            bump((value) => value + 1);
                        }}
                    />
                ) : (
                    <Toggle
                        label={clock.isPlaying() ? 'Pause' : 'Play'}
                        pressed={clock.isPlaying()}
                        theme={theme}
                        onClick={() => {
                            if (clock.isPlaying()) clock.hold(Date.now(), timeline.epochMs);
                            else clock.play(Date.now());
                            bump((value) => value + 1);
                        }}
                    />
                )}
                <Toggle
                    label="Live edge"
                    pressed={followLive}
                    theme={theme}
                    onClick={() => {
                        clock.goLive();
                        bump((value) => value + 1);
                    }}
                />
            </div>
            {accumulator.getOrigin() === 'snapshot' ? (
                <p style={{ margin: '8px 0 0', color: theme.ui.muted, lineHeight: 1.45 }}>
                    History before the snapshot time is estimated from speed and heading.
                </p>
            ) : (
                <p style={{ margin: '8px 0 0', color: theme.ui.muted, lineHeight: 1.45 }}>
                    Trails are recorded in this tab from live updates. A longer archive
                    needs a recorder later.
                </p>
            )}
        </div>
    );
}

function Toggle({
    label,
    pressed,
    onClick,
    theme,
}: {
    readonly label: string;
    readonly pressed: boolean;
    readonly onClick: () => void;
    readonly theme: (typeof THEMES)[ThemeId];
}) {
    return (
        <button
            type="button"
            aria-pressed={pressed}
            onClick={onClick}
            style={{
                flex: 1,
                padding: '7px 8px',
                borderRadius: 6,
                border: `1px solid ${theme.ui.border}`,
                background: pressed ? theme.ui.buttonActive : 'transparent',
                color: theme.ui.text,
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: 12,
            }}
        >
            {label}
        </button>
    );
}

function feedLabel(feed: FeedState): string {
    if (feed.kind === 'idle' || feed.kind === 'loading') return 'Connecting to live aircraft…';
    if (feed.kind === 'error') return feed.message;
    const count = `${feed.aircraftCount.toLocaleString()} aircraft`;
    return feed.origin === 'live' ? `Live · ${count}` : `Offline snapshot · ${count}`;
}

function attribution(feed: FeedState): string {
    if (feed.kind === 'ready' && feed.origin === 'snapshot') return 'OpenSky snapshot';
    return 'adsb.lol · ODbL';
}

function formatClock(ms: number): string {
    return new Date(ms).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    });
}
