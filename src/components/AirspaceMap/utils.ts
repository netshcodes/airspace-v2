import { IconLayer } from '@deck.gl/layers';
import { type HotBuffers } from '../../engine/types';
import { KINEMATICS_STRIDE, POSITION_STRIDE } from '../../engine/constants';
import {
    AIRCRAFT_FILL_COLOR,
    AIRCRAFT_ICON_ATLAS_URL,
    AIRCRAFT_ICON_MAPPING,
    AIRCRAFT_ICON_MAX_PX,
    AIRCRAFT_ICON_MIN_PX,
    AIRCRAFT_ICON_NAME,
    AIRCRAFT_ICON_SIZE_METERS,
    AIRCRAFT_LAYER_ID,
} from './constants';

const HEADING_OFFSET = 1;

interface BinaryAttribute {
    readonly value: Float32Array;
    readonly size: number;
}

interface BinaryAircraftData {
    readonly length: number;
    readonly attributes: {
        readonly getPosition: BinaryAttribute;
        readonly getAngle: BinaryAttribute;
    };
}

interface BuildAirspaceLayersParams {
    readonly buffers: HotBuffers;
}

const angleAttributeCache = new WeakMap<HotBuffers, BinaryAttribute>();

/**
 * Converts clockwise navigation headings (0° = North, 90° = East) from the
 * SoA kinematics buffer into counter-clockwise degrees expected by deck.gl's
 * `IconLayer`.
 *
 * @param kinematics - Flat SoA buffer storing `[velocityMps, headingDeg]` pairs.
 * @param count - Number of active aircraft slots to convert.
 * @returns Float32Array of counter-clockwise rotation angles in `[0, 360)`.
 */
export function toDeckAngles(
    kinematics: Float32Array,
    count: number
): Float32Array {
    const angles = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
        const headingDeg =
            kinematics[i * KINEMATICS_STRIDE + HEADING_OFFSET] ?? 0;
        angles[i] = (((360 - headingDeg) % 360) + 360) % 360;
    }

    return angles;
}

/**
 * Builds a per-frame binary `data` descriptor for `IconLayer`.
 *
 * Returns a fresh `data` object and a zero-copy `subarray` view over
 * `buffers.positions` so deck.gl detects in-place mutations and re-uploads
 * vertex positions to WebGL, while reusing the cached `getAngle` attribute
 * across ticks for the same snapshot.
 *
 * @param buffers - Flat SoA hot-path buffers owned by `AirspaceController`.
 * @returns Binary attribute descriptor ready for `IconLayer`.
 */
export function buildBinaryAircraftData(
    buffers: HotBuffers
): BinaryAircraftData {
    let angleAttribute = angleAttributeCache.get(buffers);
    if (angleAttribute === undefined) {
        angleAttribute = {
            value: toDeckAngles(buffers.kinematics, buffers.count),
            size: 1,
        };
        angleAttributeCache.set(buffers, angleAttribute);
    }

    return {
        length: buffers.count,
        attributes: {
            getPosition: {
                value: buffers.positions.subarray(
                    0,
                    buffers.count * POSITION_STRIDE
                ),
                size: POSITION_STRIDE,
            },
            getAngle: angleAttribute,
        },
    };
}

/**
 * Builds the deck.gl `IconLayer` stack backed by binary `Float32Array` buffers.
 *
 * Renders directional aircraft icons flat in 3D map space (`billboard: false`).
 *
 * @param params.buffers - Flat SoA hot-path buffers owned by `AirspaceController`.
 * @returns Array of deck.gl layers ready for `MapboxOverlay.setProps`.
 */
export function buildAirspaceLayers({ buffers }: BuildAirspaceLayersParams) {
    return [
        new IconLayer({
            id: AIRCRAFT_LAYER_ID,
            data: buildBinaryAircraftData(buffers),
            iconAtlas: AIRCRAFT_ICON_ATLAS_URL,
            iconMapping: AIRCRAFT_ICON_MAPPING,
            getIcon: () => AIRCRAFT_ICON_NAME,
            getColor: AIRCRAFT_FILL_COLOR,
            getSize: AIRCRAFT_ICON_SIZE_METERS,
            sizeUnits: 'meters',
            sizeMinPixels: AIRCRAFT_ICON_MIN_PX,
            sizeMaxPixels: AIRCRAFT_ICON_MAX_PX,
            billboard: false,
            pickable: true,
        }),
    ];
}
