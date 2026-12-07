import { parseOpenSkyPayload, type OpenSkyParseResult } from './parser';

export async function loadSnapshotFromUrl(
    url: string,
    signal?: AbortSignal,
): Promise<OpenSkyParseResult> {
    try {
        const response = await fetch(url, signal ? { signal } : undefined);
        if (!response.ok) {
            return {
                kind: 'error',
                message: `HTTP ${response.status} loading ${url}`,
            };
        }
        const raw: unknown = await response.json();
        return parseOpenSkyPayload(raw);
    } catch (err: unknown) {
        const message =
            err instanceof Error
                ? err.message
                : 'Network error loading snapshot';
        return { kind: 'error', message };
    }
}
