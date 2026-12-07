import { PathStyleExtension, type PathStyleExtensionProps } from '@deck.gl/extensions';
import { PathLayer } from '@deck.gl/layers';
import { buildFlownPath, buildRemainingPath } from '../../data/routes/geometry';
import type { FlightRoute } from '../../data/routes/types';

const dashExtension = new PathStyleExtension({ dash: true, dashMode: 'path' });

interface PathDatum {
    readonly path: [number, number, number][];
}

export function buildSelectedPathLayers(input: {
    readonly route: FlightRoute | null;
    readonly recorded: readonly (readonly [number, number, number])[];
    readonly current: { readonly lon: number; readonly lat: number; readonly alt: number } | null;
}) {
    if (!input.current) return [];
    const origin = input.route?.kind === 'known' ? input.route.origin : null;
    const destination = input.route?.kind === 'known' ? input.route.destination : null;
    const flown = buildFlownPath({
        origin,
        recorded: input.recorded,
        current: input.current,
    });
    const remaining = buildRemainingPath(input.current, destination);
    const layers = [];

    if (flown.length >= 2) {
        layers.push(
            new PathLayer<PathDatum>({
                id: 'selected-flown-path',
                data: [{ path: flown }],
                getPath: (datum) => datum.path,
                getColor: [15, 23, 42, 230],
                getWidth: 3,
                widthUnits: 'pixels',
                widthMinPixels: 2,
                capRounded: true,
                jointRounded: true,
                pickable: false,
            }),
        );
    }

    if (remaining && remaining.length >= 2) {
        layers.push(
            new PathLayer<PathDatum, PathStyleExtensionProps>({
                id: 'selected-remaining-path',
                data: [{ path: remaining }],
                getPath: (datum) => datum.path,
                getColor: [29, 78, 216, 200],
                getWidth: 3,
                widthUnits: 'pixels',
                widthMinPixels: 2,
                getDashArray: [2, 8],
                dashJustified: true,
                dashUnits: 'pixels',
                extensions: [dashExtension],
                capRounded: true,
                pickable: false,
            }),
        );
    }

    return layers;
}
