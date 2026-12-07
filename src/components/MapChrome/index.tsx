import { useEffect, useState } from 'react';

import type { TrackAccumulator } from '../../data/tracks/accumulator';
import type { FeedState } from '../../domain/types';
import { useUiStore } from '../../store/uiStore';
import { formatTimeline, type PlaybackClock } from './playbackClock';

interface MapChromeProps {
    readonly clock: PlaybackClock;
    readonly accumulator: TrackAccumulator;
}

export function MapChrome({ clock, accumulator }: MapChromeProps) {
    const viewMode = useUiStore((state) => state.viewMode);
    const feedMode = useUiStore((state) => state.feedMode);
    const feedState = useUiStore((state) => state.feedState);
    const setViewMode = useUiStore((state) => state.setViewMode);
    const setFeedMode = useUiStore((state) => state.setFeedMode);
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
            <section
                className="hud hud-cluster hud-panel bracket"
                aria-label="Airspace controls"
                onPointerDown={(event) => event.stopPropagation()}
            >
                <span className="bracket-tr" />
                <span className="bracket-bl" />
                <p className="hud-kicker">AIRSPACE</p>
                <div className="hud-row" role="group" aria-label="Data source">
                    <Toggle
                        label="Demo"
                        ariaLabel="Demo data"
                        pressed={feedMode === 'demo'}
                        onClick={() => setFeedMode('demo')}
                    />
                    <Toggle
                        label="Live"
                        ariaLabel="Live data"
                        pressed={feedMode === 'live'}
                        onClick={() => setFeedMode('live')}
                    />
                </div>
                <div className="hud-row" role="group" aria-label="Map view">
                    <Toggle
                        label="Planes"
                        pressed={viewMode === 'live'}
                        onClick={() => setViewMode('live')}
                    />
                    <Toggle
                        label="Trails"
                        pressed={viewMode === 'trails'}
                        onClick={() => setViewMode('trails')}
                    />
                </div>
                <p className="hud-status" role="status">
                    {feedLabel(feedState)}
                </p>
                <p className="hud-status hud-muted">
                    {attribution(feedState)}
                    {feedState.kind === 'ready'
                        ? ` · ${formatClock(feedState.updatedAtMs)}`
                        : ''}
                </p>
                {feedState.kind === 'ready' && feedState.notice ? (
                    <p className="hud-status hud-accent">{feedState.notice}</p>
                ) : null}
                {viewMode === 'trails' ? (
                    <TrailScrubber
                        clock={clock}
                        accumulator={accumulator}
                        playhead={playhead}
                        latestSec={latestSec}
                    />
                ) : null}
            </section>
    );
}

function TrailScrubber({
    clock,
    accumulator,
    playhead,
    latestSec,
}: {
    readonly clock: PlaybackClock;
    readonly accumulator: TrackAccumulator;
    readonly playhead: number;
    readonly latestSec: number;
}) {
    const [dragValue, setDragValue] = useState<number | null>(null);
    const [, bump] = useState(0);
    const timeline = accumulator.getTimeline();
    const shown = dragValue ?? playhead;
    const followLive = clock.isFollowLive();

    if (!timeline) {
        return (
            <p className="hud-status hud-muted">
                Trails appear as aircraft move. This browser session keeps about 20
                minutes of history.
            </p>
        );
    }

    return (
        <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span>{formatTimeline(shown)}</span>
                <span className="hud-muted">{formatTimeline(latestSec)}</span>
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
                style={{ width: '100%', accentColor: 'var(--hud-accent)', margin: '8px 0' }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
                {followLive ? (
                    <Toggle
                        label="Pause"
                        pressed={false}
                        onClick={() => {
                            clock.hold(Date.now(), timeline.epochMs);
                            bump((value) => value + 1);
                        }}
                    />
                ) : (
                    <Toggle
                        label={clock.isPlaying() ? 'Pause' : 'Play'}
                        pressed={clock.isPlaying()}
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
                    onClick={() => {
                        clock.goLive();
                        bump((value) => value + 1);
                    }}
                />
            </div>
            {accumulator.getOrigin() === 'snapshot' ? (
                <p className="hud-status hud-muted">
                    History before the snapshot time is estimated from speed and heading.
                </p>
            ) : (
                <p className="hud-status hud-muted">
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
    ariaLabel,
}: {
    readonly label: string;
    readonly pressed: boolean;
    readonly onClick: () => void;
    readonly ariaLabel?: string;
}) {
    return (
        <button
            type="button"
            className="hud-btn"
            aria-label={ariaLabel ?? label}
            aria-pressed={pressed}
            onClick={onClick}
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
