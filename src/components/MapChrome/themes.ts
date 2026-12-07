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

/** The only map theme. Neon and blueprint were removed. */
export const paperTheme: ThemeTokens = {
    mapStyle: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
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
        panel: 'rgba(255, 255, 255, 0.94)',
        text: '#0f172a',
        muted: '#475569',
        accent: '#1d4ed8',
        border: 'rgba(15, 23, 42, 0.14)',
        buttonActive: 'rgba(29, 78, 216, 0.12)',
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
