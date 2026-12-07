import { loadSnapshotFromUrl } from '../loadSnapshot';
import { parseCanonicalFeed } from './canonical';
import { SNAPSHOT_URL } from './constants';
import type { AircraftQuery, ParsedAircraftFeed } from './types';

export async function loadLiveFeed(
    query: AircraftQuery,
    signal?: AbortSignal,
): Promise<ParsedAircraftFeed> {
    if (signal?.aborted) return { kind: 'error', message: 'aborted' };

    const params = new URLSearchParams({
        lat: String(query.latitude),
        lon: String(query.longitude),
        radiusNm: String(query.radiusNm),
    });

    try {
        const response = await fetch(
            `/api/aircraft?${params.toString()}`,
            signal
                ? { signal, headers: { accept: 'application/json' } }
                : { headers: { accept: 'application/json' } },
        );
        const raw: unknown = await response.json().catch(() => null);
        if (!response.ok) {
            return { kind: 'error', message: readErrorMessage(raw, response.status) };
        }
        return parseCanonicalFeed(raw);
    } catch (err: unknown) {
        if (isAbortError(err) || signal?.aborted) {
            return { kind: 'error', message: 'aborted' };
        }
        return {
            kind: 'error',
            message: err instanceof Error ? err.message : 'Live feed failed',
        };
    }
}

export async function loadSnapshotFeed(
    signal?: AbortSignal,
): Promise<ParsedAircraftFeed> {
    const result = await loadSnapshotFromUrl(SNAPSHOT_URL, signal);
    if (signal?.aborted) return { kind: 'error', message: 'aborted' };
    if (result.kind === 'error') return result;
    return {
        kind: 'ok',
        updatedAtMs: result.updatedAtMs,
        records: result.records,
        skippedCount: result.skippedCount,
    };
}

function readErrorMessage(raw: unknown, status: number): string {
    if (
        typeof raw === 'object' &&
        raw !== null &&
        'message' in raw &&
        typeof raw.message === 'string' &&
        raw.message.length > 0
    ) {
        return raw.message;
    }
    return `Live feed HTTP ${status}`;
}

function isAbortError(err: unknown): boolean {
    return (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
    );
}
