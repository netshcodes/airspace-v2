import type { AircraftMeta, AircraftRecord, FeedOrigin } from '../../domain/types';
import { distanceMeters } from '../../engine/geo';
import { DEG_TO_RAD } from '../../engine/constants';
import type { HotBuffers } from '../../engine/types';
import { POSITION_STRIDE } from '../../engine/constants';
import {
    DEFAULT_TRACK_LIMITS,
    SNAPSHOT_TRAIL_SEED_MS,
    SNAPSHOT_TRAIL_STEP_MS,
    type TrackLimits,
} from './constants';
import { estimatePastFixes } from './estimate';
import type { TrackFix, TrackSessionDocument, TripTrack } from './types';

interface StoredTrack extends TripTrack {
    kinds: TrackFix['kind'][];
}

/**
 * In-memory track buffer for the open tab. It samples the rendered positions
 * (live interpolation or snapshot dead reckoning) and can emit a
 * {@link TrackSessionDocument} for a future recorder. Nothing here is sent
 * to a server.
 */
export class TrackAccumulator {
    private origin: FeedOrigin = 'live';
    private epochMs: number | null = null;
    private lastSampleMs = 0;
    private version = 0;
    private readonly tracks = new Map<string, StoredTrack>();
    private readonly order: string[] = [];
    private published: TripTrack[] = [];

    constructor(private readonly limits: TrackLimits = DEFAULT_TRACK_LIMITS) {}

    reset(origin: FeedOrigin): void {
        this.origin = origin;
        this.epochMs = null;
        this.lastSampleMs = 0;
        this.tracks.clear();
        this.order.length = 0;
        this.published = [];
        this.version += 1;
    }

    getOrigin(): FeedOrigin {
        return this.origin;
    }

    getVersion(): number {
        return this.version;
    }

    getTripTracks(): readonly TripTrack[] {
        return this.published;
    }

    getTrackPath(icao24: string): readonly [number, number, number][] {
        return this.tracks.get(icao24)?.path ?? [];
    }

    getTimeline(): { epochMs: number; endSec: number } | null {
        if (this.epochMs === null || this.published.length === 0) return null;
        let endSec = 0;
        for (const track of this.published) {
            const last = track.timestamps[track.timestamps.length - 1];
            if (last !== undefined && last > endSec) endSec = last;
        }
        return { epochMs: this.epochMs, endSec };
    }

    /**
     * Samples the hot buffers at a low rate. Safe to call from the 60Hz frame
     * listener: it returns immediately between samples and does not touch React.
     */
    sample(
        buffers: HotBuffers,
        metaAt: (index: number) => AircraftMeta | undefined,
        nowMs: number,
    ): void {
        if (
            this.lastSampleMs !== 0 &&
            nowMs - this.lastSampleMs < this.limits.sampleIntervalMs
        ) {
            return;
        }
        if (buffers.count === 0) return;

        let changed = false;
        for (let index = 0; index < buffers.count; index += 1) {
            const meta = metaAt(index);
            if (!meta) continue;
            const offset = index * POSITION_STRIDE;
            const lon = buffers.positions[offset];
            const lat = buffers.positions[offset + 1];
            const alt = buffers.positions[offset + 2];
            if (lon === undefined || lat === undefined || alt === undefined) continue;
            if (this.epochMs === null) this.epochMs = nowMs;
            changed =
                this.addFix(meta, {
                    tMs: nowMs,
                    lon,
                    lat,
                    alt,
                    kind: 'observed',
                }) || changed;
        }

        this.lastSampleMs = nowMs;
        if (changed) this.publish();
    }

    /**
     * Snapshot mode has a single fix per aircraft. Seed a few minutes of
     * estimated trail so the scrubber is usable before dead reckoning builds
     * real samples. Live mode does not call this.
     */
    seedSnapshot(
        records: readonly AircraftRecord[],
        nowMs: number,
        center: { readonly lon: number; readonly lat: number },
    ): void {
        this.reset('snapshot');
        this.epochMs = nowMs - SNAPSHOT_TRAIL_SEED_MS;
        this.lastSampleMs = nowMs;
        const chosen = closestRecords(records, center, this.limits.maxAircraft);
        for (const record of chosen) {
            const fixes = estimatePastFixes(
                record,
                nowMs,
                SNAPSHOT_TRAIL_SEED_MS,
                SNAPSHOT_TRAIL_STEP_MS,
            );
            for (const fix of fixes) this.addFix(record.meta, fix);
        }
        this.publish();
    }

    toSessionDocument(nowMs: number): TrackSessionDocument {
        const tracks = [];
        for (const id of this.order) {
            const track = this.tracks.get(id);
            if (!track) continue;
            const epochMs = this.epochMs ?? nowMs;
            tracks.push({
                icao24: track.icao24,
                callsign: track.callsign,
                fixes: track.path.map((point, index) => ({
                    tMs: epochMs + (track.timestamps[index] ?? 0) * 1000,
                    lon: point[0] ?? 0,
                    lat: point[1] ?? 0,
                    alt: point[2] ?? 0,
                    kind: track.kinds[index] ?? 'observed',
                })),
            });
        }
        return {
            version: 1,
            origin: this.origin,
            startedAtMs: this.epochMs ?? nowMs,
            updatedAtMs: nowMs,
            tracks,
        };
    }

    private addFix(meta: AircraftMeta, fix: TrackFix): boolean {
        let track = this.tracks.get(meta.id);
        if (!track) {
            if (this.tracks.size >= this.limits.maxAircraft) return false;
            if (this.epochMs === null || fix.tMs < this.epochMs) this.epochMs = fix.tMs;
            track = {
                icao24: meta.id,
                callsign: meta.callsign,
                path: [],
                timestamps: [],
                kinds: [],
            };
            this.tracks.set(meta.id, track);
            this.order.push(meta.id);
        } else if (meta.callsign.length > 0 && meta.callsign !== meta.id) {
            track.callsign = meta.callsign;
        }

        const epochMs = this.epochMs ?? fix.tMs;
        const timestamp = (fix.tMs - epochMs) / 1000;
        const lastTimestamp = track.timestamps[track.timestamps.length - 1];
        if (lastTimestamp !== undefined && timestamp <= lastTimestamp) return false;

        const lastPoint = track.path[track.path.length - 1];
        if (lastPoint) {
            const moved = distanceMeters(
                lastPoint[0] ?? fix.lon,
                lastPoint[1] ?? fix.lat,
                fix.lon,
                fix.lat,
            );
            if (moved < this.limits.minMoveMeters) return false;
        }

        if (track.path.length >= this.limits.maxFixes) {
            const drop = Math.max(1, Math.floor(this.limits.maxFixes / 10));
            track.path.splice(0, drop);
            track.timestamps.splice(0, drop);
            track.kinds.splice(0, drop);
        }

        track.path.push([fix.lon, fix.lat, fix.alt]);
        track.timestamps.push(timestamp);
        track.kinds.push(fix.kind);
        return true;
    }

    private publish(): void {
        const next: TripTrack[] = [];
        for (const id of this.order) {
            const track = this.tracks.get(id);
            if (track && track.path.length >= 2) next.push(track);
        }
        this.published = next;
        this.version += 1;
    }
}

function closestRecords(
    records: readonly AircraftRecord[],
    center: { readonly lon: number; readonly lat: number },
    limit: number,
): readonly AircraftRecord[] {
    if (records.length <= limit) return records;
    const cos = Math.cos(center.lat * DEG_TO_RAD);
    return [...records]
        .sort((a, b) => rank(a, center, cos) - rank(b, center, cos))
        .slice(0, limit);
}

function rank(
    record: AircraftRecord,
    center: { readonly lon: number; readonly lat: number },
    cosLat: number,
): number {
    const dLat = record.lat - center.lat;
    const dLon = (record.lon - center.lon) * cosLat;
    return dLat * dLat + dLon * dLon;
}
