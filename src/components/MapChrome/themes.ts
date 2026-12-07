export type ThemeId = 'neon' | 'blueprint' | 'paper';

const DARK_MAP = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const LIGHT_MAP = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

export interface ThemePaint {
    readonly layerId: string;
    readonly prop: 'background-color' | 'fill-color' | 'line-color';
    readonly value: string;
}

export interface ThemeTokens {
    readonly id: ThemeId;
    readonly label: string;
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

export const THEMES: Record<ThemeId, ThemeTokens> = {
    neon: {
        id: 'neon',
        label: 'Neon',
        mapStyle: DARK_MAP,
        pageBackground: '#0b0e14',
        iconColor: [56, 189, 248, 235],
        trailWidth: 3,
        trailPalette: [
            [56, 189, 248],
            [244, 114, 182],
            [250, 204, 21],
            [74, 222, 128],
            [167, 139, 250],
            [251, 146, 60],
        ],
        ui: {
            panel: 'rgba(11, 14, 20, 0.88)',
            text: '#e2e8f0',
            muted: '#94a3b8',
            accent: '#38bdf8',
            border: 'rgba(56, 189, 248, 0.35)',
            buttonActive: 'rgba(56, 189, 248, 0.22)',
        },
    },
    blueprint: {
        id: 'blueprint',
        label: 'Blueprint',
        mapStyle: DARK_MAP,
        pageBackground: '#071426',
        iconColor: [186, 230, 253, 235],
        trailWidth: 2,
        trailPalette: [
            [224, 242, 254],
            [125, 211, 252],
            [186, 230, 253],
            [241, 245, 249],
            [147, 197, 253],
        ],
        ui: {
            panel: 'rgba(7, 20, 38, 0.92)',
            text: '#e0f2fe',
            muted: '#7dd3fc',
            accent: '#7dd3fc',
            border: 'rgba(125, 211, 252, 0.4)',
            buttonActive: 'rgba(125, 211, 252, 0.18)',
        },
    },
    paper: {
        id: 'paper',
        label: 'Paper',
        mapStyle: LIGHT_MAP,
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
    },
};

export const THEME_IDS: readonly ThemeId[] = ['neon', 'blueprint', 'paper'];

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
    const fallback: readonly [number, number, number] = palette[0] ?? [255, 255, 255];
    if (palette.length === 0) return fallback;
    return palette[hashIcao(icao) % palette.length] ?? fallback;
}

/** Blueprint recolors the dark basemap in place. Neon and paper use the stock style. */
export function listThemePaints(
    themeId: ThemeId,
    layers: readonly { readonly id: string; readonly type: string }[],
): readonly ThemePaint[] {
    if (themeId !== 'blueprint') return [];
    const paints: ThemePaint[] = [];
    for (const layer of layers) {
        const paint = blueprintPaint(layer);
        if (paint) paints.push({ layerId: layer.id, ...paint });
    }
    return paints;
}

function blueprintPaint(layer: {
    readonly id: string;
    readonly type: string;
}): { prop: ThemePaint['prop']; value: string } | null {
    if (layer.id === 'background' && layer.type === 'background') {
        return { prop: 'background-color', value: '#071426' };
    }
    if (layer.type === 'fill' && layer.id.startsWith('water')) {
        return { prop: 'fill-color', value: '#0b3a5c' };
    }
    if (
        layer.type === 'fill' &&
        (layer.id.startsWith('land') || layer.id.startsWith('park'))
    ) {
        return { prop: 'fill-color', value: '#0a1c33' };
    }
    if (layer.type === 'fill' && layer.id.startsWith('building')) {
        return { prop: 'fill-color', value: '#102848' };
    }
    if (layer.type === 'line' && layer.id.startsWith('boundary')) {
        return { prop: 'line-color', value: '#1e4d86' };
    }
    if (
        layer.type === 'line' &&
        (layer.id.includes('road') ||
            layer.id.includes('bridge') ||
            layer.id.includes('tunnel') ||
            layer.id.startsWith('aeroway') ||
            layer.id.startsWith('rail'))
    ) {
        return {
            prop: 'line-color',
            value: layer.id.includes('case') ? '#14385c' : '#9ad7f5',
        };
    }
    return null;
}
