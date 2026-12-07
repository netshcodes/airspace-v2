import { IconLayer, ScatterplotLayer } from '@deck.gl/layers';
import type { PickingInfo } from '@deck.gl/core';
import type {
    SelectedAircraftTelemetry,
    SelectionState,
} from '../../domain/types';
import { KINEMATICS_STRIDE, POSITION_STRIDE } from '../../engine/constants';
import type { HotBuffers } from '../../engine/types';
import {
    AIRCRAFT_ICON_ATLAS_URL,
    AIRCRAFT_ICON_MAPPING,
    AIRCRAFT_ICON_MAX_PX,
    AIRCRAFT_ICON_MIN_PX,
    AIRCRAFT_ICON_NAME,
    AIRCRAFT_ICON_SIZE_METERS,
    AIRCRAFT_LAYER_ID,
    MAX_FOLLOW_PITCH_DEG,
    METERS_PER_DEGREE_LAT,
    SELECTED_RING_COLOR,
    SELECTED_RING_LAYER_ID,
    SELECTED_RING_MAX_PX,
    SELECTED_RING_MIN_PX,
    SELECTED_RING_RADIUS_METERS,
} from './constants';

const HEADING_OFFSET = 1;
const DEG_TO_RAD = Math.PI / 180;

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
    readonly headingRevision: number;
    readonly iconColor: [number, number, number, number];
    readonly selectedIndex?: number | undefined;
    readonly onClickAircraft?: ((index: number) => void) | undefined;
    readonly onHoverAircraft?: ((hovering: boolean) => void) | undefined;
    readonly ringScale?: number;
}

interface FollowCenterParams {
    readonly longitude: number;
    readonly latitude: number;
    readonly altitudeMeters: number;
    readonly pitchDeg: number;
    readonly bearingDeg: number;
}

const angleAttributeCache = new WeakMap<
    HotBuffers,
    { readonly revision: number; readonly attribute: BinaryAttribute }
>();

/**
 * Computes the ground `[longitude, latitude]` camera target that places an
 * elevated 3D aircraft at the exact center of a pitched MapLibre viewport.
 *
 * Compensates for perspective shift by projecting `altitudeMeters * tan(pitch)`
 * forward along the camera's bearing in Web Mercator space.
 *
 * @param params - Aircraft 3D position and current MapLibre camera pitch/bearing.
 * @returns Ground `[longitude, latitude]` target for `map.jumpTo` or `map.flyTo`.
 */
export function computeFollowCenter({
    longitude,
    latitude,
    altitudeMeters,
    pitchDeg,
    bearingDeg,
}: FollowCenterParams): [number, number] {
    if (altitudeMeters <= 0 || pitchDeg <= 0) {
        return [longitude, latitude];
    }

    const clampedPitchRad =
        Math.min(pitchDeg, MAX_FOLLOW_PITCH_DEG) * DEG_TO_RAD;
    const bearingRad = bearingDeg * DEG_TO_RAD;
    const horizontalOffsetMeters = altitudeMeters * Math.tan(clampedPitchRad);

    const northMeters = horizontalOffsetMeters * Math.cos(bearingRad);
    const eastMeters = horizontalOffsetMeters * Math.sin(bearingRad);

    const cosLat = Math.max(Math.cos(latitude * DEG_TO_RAD), 0.01);
    const targetLat = Math.max(
        -85,
        Math.min(85, latitude + northMeters / METERS_PER_DEGREE_LAT)
    );
    const targetLon = longitude + eastMeters / (METERS_PER_DEGREE_LAT * cosLat);

    return [targetLon, targetLat];
}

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
 * Reads the current position and kinematics for a single aircraft slot from
 * the flat SoA buffers.
 *
 * @param buffers - Flat SoA hot-path buffers owned by `AirspaceController`.
 * @param index - Zero-based slot index returned by deck.gl binary picking.
 * @returns Snapshot of live telemetry for the slot, or `null` if out of bounds.
 */
export function readAircraftTelemetry(
    buffers: HotBuffers,
    index: number
): SelectedAircraftTelemetry | null {
    if (index < 0 || index >= buffers.count) {
        return null;
    }

    const posOffset = index * POSITION_STRIDE;
    const kinOffset = index * KINEMATICS_STRIDE;

    return {
        longitude: buffers.positions[posOffset] ?? 0,
        latitude: buffers.positions[posOffset + 1] ?? 0,
        altitudeMeters: buffers.positions[posOffset + 2] ?? 0,
        velocityMps: buffers.kinematics[kinOffset] ?? 0,
        headingDeg: buffers.kinematics[kinOffset + 1] ?? 0,
        verticalRateMps: null,
    };
}

/**
 * Builds a per-frame binary `data` descriptor for `IconLayer`.
 *
 * @param buffers - Flat SoA hot-path buffers owned by `AirspaceController`.
 * @returns Binary attribute descriptor ready for `IconLayer`.
 */
export function buildBinaryAircraftData(
    buffers: HotBuffers,
    headingRevision: number,
): BinaryAircraftData {
    let cached = angleAttributeCache.get(buffers);
    if (cached === undefined || cached.revision !== headingRevision) {
        cached = {
            revision: headingRevision,
            attribute: {
                value: toDeckAngles(buffers.kinematics, buffers.count),
                size: 1,
            },
        };
        angleAttributeCache.set(buffers, cached);
    }
    const angleAttribute = cached.attribute;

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
 * Builds the deck.gl layer stack backed by binary `Float32Array` buffers,
 * plus an optional reticle ring around the currently selected aircraft.
 *
 * @param params.buffers - Flat SoA hot-path buffers owned by `AirspaceController`.
 * @param params.selectedIndex - Optional slot index to highlight with a ring.
 * @param params.onClickAircraft - Optional callback invoked with the clicked slot index.
 * @returns Array of deck.gl layers ready for `MapboxOverlay.setProps`.
 */
export function buildAirspaceLayers({
    buffers,
    headingRevision,
    iconColor,
    selectedIndex,
    onClickAircraft,
    onHoverAircraft,
    ringScale = 1,
}: BuildAirspaceLayersParams) {
    const iconLayer = new IconLayer({
        id: AIRCRAFT_LAYER_ID,
        data: buildBinaryAircraftData(buffers, headingRevision),
        iconAtlas: AIRCRAFT_ICON_ATLAS_URL,
        iconMapping: AIRCRAFT_ICON_MAPPING,
        getIcon: () => AIRCRAFT_ICON_NAME,
        getColor: iconColor,
        getSize: AIRCRAFT_ICON_SIZE_METERS,
        sizeUnits: 'meters',
        sizeMinPixels: AIRCRAFT_ICON_MIN_PX,
        sizeMaxPixels: AIRCRAFT_ICON_MAX_PX,
        billboard: false,
        pickable: true,
        autoHighlight: true,
        highlightColor: [12, 74, 110, 255],
        onHover: (info: PickingInfo) => {
            onHoverAircraft?.(info.index >= 0);
        },
        onClick: (info: PickingInfo) => {
            if (info.index >= 0) {
                onClickAircraft?.(info.index);
            }
        },
    });

    const selected =
        selectedIndex !== undefined
            ? readAircraftTelemetry(buffers, selectedIndex)
            : null;

    if (!selected) {
        return [iconLayer];
    }

    const ringLayer = new ScatterplotLayer<SelectedAircraftTelemetry>({
        id: SELECTED_RING_LAYER_ID,
        data: [selected],
        getPosition: (d) => [d.longitude, d.latitude, d.altitudeMeters],
        getRadius: SELECTED_RING_RADIUS_METERS * ringScale,
        radiusMinPixels: SELECTED_RING_MIN_PX,
        radiusMaxPixels: SELECTED_RING_MAX_PX,
        filled: false,
        stroked: true,
        getLineColor: SELECTED_RING_COLOR,
        lineWidthMinPixels: 2,
        pickable: false,
    });

    return [iconLayer, ringLayer];
}

/**
 * Determines whether a selection state transition should fly and zoom the
 * camera to the tracked aircraft.
 *
 * Returns `true` when selecting an aircraft, switching to a different slot,
 * or clicking Re-center & Follow. Returns `false` on periodic 4Hz telemetry
 * refreshes for the same already-followed slot.
 *
 * @param prev - Previous selection state from `useUiStore`.
 * @param next - Next selection state from `useUiStore`.
 * @returns `true` if the map should fly and zoom to the selected aircraft.
 */
export function shouldFlyToSelection(
    prev: SelectionState,
    next: SelectionState
): boolean {
    if (next.kind !== 'selected' || !next.isFollowing) {
        return false;
    }

    if (prev.kind !== 'selected') {
        return true;
    }

    return prev.index !== next.index || !prev.isFollowing;
}
