import { MAP_STYLE } from '../AirspaceMap/constants';

export interface ThemeTokens {
    readonly mapStyle: string;
    readonly pageBackground: string;
    readonly iconColor: [number, number, number, number];
    readonly trailPalette: readonly [number, number, number][];
    readonly trailWidth: number;
    readonly ui: {
        readonly panel: string;
        readonly text: string;
        readonly muted: string;
        readonly accent: string;
        readonly border: string;
        readonly buttonActive: string;
    };
}

/** The only map theme. Swap `MAP_STYLE` to change the basemap. */
export const paperTheme: ThemeTokens = {
    mapStyle: MAP_STYLE,
    pageBackground: '#f4f6f8',
    iconColor: [15, 23, 42, 230],
    trailWidth: 2,
    trailPalette: [
        [15, 23, 42],
        [30, 64, 175],
        [185, 28, 28],
        [15, 118, 110],
        [120, 53, 15],
    ],
    ui: {
        panel: 'rgba(247, 249, 251, 0.86)',
        text: '#101820',
        muted: '#3c4b5c',
        accent: '#0c4a6e',
        border: 'rgba(16, 24, 32, 0.16)',
        buttonActive: 'rgba(12, 74, 110, 0.1)',
    },
};

export function hashIcao(icao: string): number {
    let hash = 2166136261;
    for (let index = 0; index < icao.length; index += 1) {
        hash ^= icao.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

export function trailColor(
    icao: string,
    palette: readonly (readonly [number, number, number])[],
): readonly [number, number, number] {
    const fallback: readonly [number, number, number] = palette[0] ?? [15, 23, 42];
    if (palette.length === 0) return fallback;
    return palette[hashIcao(icao) % palette.length] ?? fallback;
}
