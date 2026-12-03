import { ScatterplotLayer } from '@deck.gl/layers';
import { type HotBuffers } from '../../engine/types';
import { POSITION_STRIDE } from '../../engine/constants';
import {
    AIRCRAFT_FILL_COLOR,
    AIRCRAFT_LAYER_ID,
    AIRCRAFT_RADIUS_MAX_PX,
    AIRCRAFT_RADIUS_METERS,
    AIRCRAFT_RADIUS_MIN_PX,
} from './constants';

interface BuildAirspaceLayersParams {
    readonly buffers: HotBuffers;
    readonly generation: number;
}

/**
 * Builds the deck.gl layer stack backed by binary Float32Array buffers.
 *
 * Passes the SoA `positions` buffer directly to WebGL to avoid per-frame JS
 * object iteration, using `generation` to signal in-place mutations.
 *
 * @param params.buffers - Flat SoA hot-path buffers owned by AirspaceController.
 * @param params.generation - Monotonic counter incremented on each simulation step.
 * @returns Array of deck.gl layers ready for `MapboxOverlay.setProps`.
 */
export function buildAirspaceLayers({
    buffers,
    generation,
}: BuildAirspaceLayersParams) {
    return [
        new ScatterplotLayer({
            id: AIRCRAFT_LAYER_ID,
            data: {
                length: buffers.count,
                attributes: {
                    getPosition: {
                        value: buffers.positions,
                        size: POSITION_STRIDE,
                    },
                },
            },
            getFillColor: AIRCRAFT_FILL_COLOR,
            getRadius: AIRCRAFT_RADIUS_METERS,
            radiusMinPixels: AIRCRAFT_RADIUS_MIN_PX,
            radiusMaxPixels: AIRCRAFT_RADIUS_MAX_PX,
            pickable: true,
            updateTriggers: {
                getPosition: generation,
            },
        }),
    ];
}
