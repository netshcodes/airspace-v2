import type { AircraftMeta, AircraftRecord } from '../domain/types';
import { KINEMATICS_STRIDE, POSITION_STRIDE } from './constants';
import { lerp, lerpLongitude, smoothstep01 } from './interpolate';
import type { HotBuffers } from './types';

const MIN_INTERP_MS = 800;
const MAX_INTERP_MS = 20_000;

export interface ReconcileTiming {
    readonly staleAfterMs: number;
    readonly fallbackWindowMs: number;
}

export interface ReconcileStats {
    readonly added: number;
    readonly updated: number;
    readonly removed: number;
    readonly count: number;
}

interface MutableHotBuffers {
    count: number;
    positions: Float32Array;
    kinematics: Float32Array;
}

/**
 * Dense aircraft slots. Live polls retarget an existing ICAO24 without
 * overwriting the rendered position, so the animation loop can ease toward
 * the new fix instead of snapping.
 */
export class AircraftSlots {
    revision = 0;

    private count = 0;
    private capacity: number;
    private positions: Float32Array;
    private kinematics: Float32Array;
    private origins: Float32Array;
    private targets: Float32Array;
    private interpStartMs: Float64Array;
    private interpEndMs: Float64Array;
    private lastSeenMs: Float64Array;
    private verticalRates: Float32Array;
    private meta: (AircraftMeta | null)[];
    private readonly indexByIcao = new Map<string, number>();
    private hot: MutableHotBuffers;

    constructor(initialCapacity = 256) {
        this.capacity = Math.max(1, initialCapacity);
        this.positions = new Float32Array(this.capacity * POSITION_STRIDE);
        this.kinematics = new Float32Array(this.capacity * KINEMATICS_STRIDE);
        this.origins = new Float32Array(this.capacity * POSITION_STRIDE);
        this.targets = new Float32Array(this.capacity * POSITION_STRIDE);
        this.interpStartMs = new Float64Array(this.capacity);
        this.interpEndMs = new Float64Array(this.capacity);
        this.lastSeenMs = new Float64Array(this.capacity);
        this.verticalRates = new Float32Array(this.capacity);
        this.meta = new Array<AircraftMeta | null>(this.capacity).fill(null);
        this.hot = {
            count: 0,
            positions: this.positions,
            kinematics: this.kinematics,
        };
    }

    reset(records: readonly AircraftRecord[], nowMs: number): void {
        this.indexByIcao.clear();
        this.count = 0;
        this.ensure(Math.max(records.length, 1));
        for (const record of records) {
            if (this.indexByIcao.has(record.meta.id)) continue;
            this.allocate(record, nowMs);
        }
        this.revision += 1;
        this.hot.count = this.count;
    }

    reconcile(
        records: readonly AircraftRecord[],
        nowMs: number,
        timing: ReconcileTiming,
    ): ReconcileStats {
        const seen = new Set<string>();
        let added = 0;
        let updated = 0;

        for (const record of records) {
            const id = record.meta.id;
            if (seen.has(id)) continue;
            seen.add(id);

            const existing = this.indexByIcao.get(id);
            if (existing === undefined) {
                this.allocate(record, nowMs);
                added += 1;
            } else {
                this.retarget(existing, record, nowMs, timing.fallbackWindowMs);
                updated += 1;
            }
        }

        const doomed: number[] = [];
        for (let index = 0; index < this.count; index += 1) {
            const seenAt = this.lastSeenMs[index] ?? 0;
            if (nowMs - seenAt > timing.staleAfterMs) doomed.push(index);
        }
        for (let cursor = doomed.length - 1; cursor >= 0; cursor -= 1) {
            const index = doomed[cursor];
            if (index !== undefined) this.removeAt(index);
        }

        this.revision += 1;
        this.hot.count = this.count;
        return { added, updated, removed: doomed.length, count: this.count };
    }

    /** Writes eased positions for slots that still have an open fix window. */
    applyInterpolation(nowMs: number): void {
        for (let index = 0; index < this.count; index += 1) {
            const end = this.interpEndMs[index] ?? 0;
            if (end <= 0) continue;

            const offset = index * POSITION_STRIDE;
            const originLon = this.origins[offset];
            const originLat = this.origins[offset + 1];
            const originAlt = this.origins[offset + 2];
            const targetLon = this.targets[offset];
            const targetLat = this.targets[offset + 1];
            const targetAlt = this.targets[offset + 2];
            if (
                originLon === undefined ||
                originLat === undefined ||
                originAlt === undefined ||
                targetLon === undefined ||
                targetLat === undefined ||
                targetAlt === undefined
            ) {
                continue;
            }

            if (nowMs >= end) {
                this.positions[offset] = targetLon;
                this.positions[offset + 1] = targetLat;
                this.positions[offset + 2] = targetAlt;
                this.interpEndMs[index] = 0;
                continue;
            }

            const start = this.interpStartMs[index] ?? nowMs;
            const span = end - start;
            const t = span <= 0 ? 1 : smoothstep01((nowMs - start) / span);
            this.positions[offset] = lerpLongitude(originLon, targetLon, t);
            this.positions[offset + 1] = lerp(originLat, targetLat, t);
            this.positions[offset + 2] = lerp(originAlt, targetAlt, t);
        }
    }

    getBuffers(): HotBuffers {
        this.hot.count = this.count;
        return this.hot;
    }

    getMeta(index: number): AircraftMeta | undefined {
        if (index < 0 || index >= this.count) return undefined;
        return this.meta[index] ?? undefined;
    }

    getIndex(icao24: string): number | undefined {
        return this.indexByIcao.get(icao24);
    }

    getVerticalRate(index: number): number | null {
        if (index < 0 || index >= this.count) return null;
        const value = this.verticalRates[index];
        return value === undefined || Number.isNaN(value) ? null : value;
    }

    findCallsign(candidates: readonly string[]): { index: number; meta: AircraftMeta } | null {
        for (const candidate of candidates) {
            const wanted = candidate.trim().toUpperCase();
            if (wanted.length === 0) continue;
            for (let index = 0; index < this.count; index += 1) {
                const meta = this.meta[index];
                if (meta && meta.callsign.trim().toUpperCase() === wanted) {
                    return { index, meta };
                }
            }
        }
        return null;
    }

    private allocate(record: AircraftRecord, nowMs: number): void {
        this.ensure(this.count + 1);
        const index = this.count;
        this.count += 1;
        writePosition(this.positions, index, record);
        writePosition(this.origins, index, record);
        writePosition(this.targets, index, record);
        writeKinematics(this.kinematics, index, record);
        this.interpStartMs[index] = nowMs;
        this.interpEndMs[index] = 0;
        this.lastSeenMs[index] = nowMs;
        this.verticalRates[index] = record.verticalRateMps ?? Number.NaN;
        this.meta[index] = record.meta;
        this.indexByIcao.set(record.meta.id, index);
    }

    private retarget(
        index: number,
        record: AircraftRecord,
        nowMs: number,
        fallbackWindowMs: number,
    ): void {
        const offset = index * POSITION_STRIDE;
        const currentLon = this.positions[offset] ?? record.lon;
        const currentLat = this.positions[offset + 1] ?? record.lat;
        const currentAlt = this.positions[offset + 2] ?? record.altitude;
        this.origins[offset] = currentLon;
        this.origins[offset + 1] = currentLat;
        this.origins[offset + 2] = currentAlt;
        writePosition(this.targets, index, record);
        writeKinematics(this.kinematics, index, record);
        this.verticalRates[index] = record.verticalRateMps ?? Number.NaN;
        this.meta[index] = record.meta;

        const previousSeen = this.lastSeenMs[index] ?? nowMs;
        const windowMs = interpolationWindow(nowMs - previousSeen, fallbackWindowMs);
        this.interpStartMs[index] = nowMs;
        this.interpEndMs[index] = nowMs + windowMs;
        this.lastSeenMs[index] = nowMs;
    }

    private removeAt(index: number): void {
        const last = this.count - 1;
        const removed = this.meta[index];
        if (removed) this.indexByIcao.delete(removed.id);

        if (index < last) {
            this.copySlot(last, index);
            const moved = this.meta[index];
            if (moved) this.indexByIcao.set(moved.id, index);
        }

        this.clearSlot(last);
        this.count = last;
    }

    private copySlot(from: number, to: number): void {
        copyStride(this.positions, from, to, POSITION_STRIDE);
        copyStride(this.kinematics, from, to, KINEMATICS_STRIDE);
        copyStride(this.origins, from, to, POSITION_STRIDE);
        copyStride(this.targets, from, to, POSITION_STRIDE);
        const start = this.interpStartMs[from];
        const end = this.interpEndMs[from];
        const seen = this.lastSeenMs[from];
        if (start !== undefined) this.interpStartMs[to] = start;
        if (end !== undefined) this.interpEndMs[to] = end;
        if (seen !== undefined) this.lastSeenMs[to] = seen;
        const climb = this.verticalRates[from];
        if (climb !== undefined) this.verticalRates[to] = climb;
        this.meta[to] = this.meta[from] ?? null;
    }

    private clearSlot(index: number): void {
        this.meta[index] = null;
        const position = index * POSITION_STRIDE;
        const kinematics = index * KINEMATICS_STRIDE;
        this.positions[position] = 0;
        this.positions[position + 1] = 0;
        this.positions[position + 2] = 0;
        this.kinematics[kinematics] = 0;
        this.kinematics[kinematics + 1] = 0;
        this.interpStartMs[index] = 0;
        this.interpEndMs[index] = 0;
        this.lastSeenMs[index] = 0;
        this.verticalRates[index] = Number.NaN;
    }

    private ensure(minCapacity: number): void {
        if (minCapacity <= this.capacity) return;
        const next = Math.max(minCapacity, this.capacity * 2);
        const positions = new Float32Array(next * POSITION_STRIDE);
        const kinematics = new Float32Array(next * KINEMATICS_STRIDE);
        const origins = new Float32Array(next * POSITION_STRIDE);
        const targets = new Float32Array(next * POSITION_STRIDE);
        const interpStartMs = new Float64Array(next);
        const interpEndMs = new Float64Array(next);
        const lastSeenMs = new Float64Array(next);
        const verticalRates = new Float32Array(next);
        const meta: (AircraftMeta | null)[] = new Array(next).fill(null);

        positions.set(this.positions);
        kinematics.set(this.kinematics);
        origins.set(this.origins);
        targets.set(this.targets);
        interpStartMs.set(this.interpStartMs);
        interpEndMs.set(this.interpEndMs);
        lastSeenMs.set(this.lastSeenMs);
        verticalRates.set(this.verticalRates);
        for (let index = 0; index < this.count; index += 1) {
            meta[index] = this.meta[index] ?? null;
        }

        this.capacity = next;
        this.positions = positions;
        this.kinematics = kinematics;
        this.origins = origins;
        this.targets = targets;
        this.interpStartMs = interpStartMs;
        this.interpEndMs = interpEndMs;
        this.lastSeenMs = lastSeenMs;
        this.verticalRates = verticalRates;
        this.meta = meta;
        this.hot = { count: this.count, positions, kinematics };
    }
}

function interpolationWindow(gapMs: number, fallbackMs: number): number {
    const gap = Number.isFinite(gapMs) && gapMs > 0 ? gapMs : fallbackMs;
    return Math.min(MAX_INTERP_MS, Math.max(MIN_INTERP_MS, gap));
}

function writePosition(
    array: Float32Array,
    index: number,
    record: AircraftRecord,
): void {
    const offset = index * POSITION_STRIDE;
    array[offset] = record.lon;
    array[offset + 1] = record.lat;
    array[offset + 2] = record.altitude;
}

function writeKinematics(
    array: Float32Array,
    index: number,
    record: AircraftRecord,
): void {
    const offset = index * KINEMATICS_STRIDE;
    array[offset] = record.velocity;
    array[offset + 1] = record.heading;
}

function copyStride(
    array: Float32Array,
    from: number,
    to: number,
    stride: number,
): void {
    const src = from * stride;
    const dst = to * stride;
    for (let offset = 0; offset < stride; offset += 1) {
        const value = array[src + offset];
        if (value !== undefined) array[dst + offset] = value;
    }
}
