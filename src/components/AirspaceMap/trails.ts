import { TripsLayer } from '@deck.gl/geo-layers';
import type { PickingInfo } from '@deck.gl/core';
import { TRAIL_LENGTH_SECONDS } from '../../data/tracks/constants';
import type { TripTrack } from '../../data/tracks/types';
import { paperTheme, trailColor, type ThemeTokens } from '../MapChrome/themes';

interface BuildTrailLayerParams {
    readonly tracks: readonly TripTrack[];
    readonly currentTime: number;
    readonly theme: ThemeTokens;
    readonly onClickTrack: (track: TripTrack) => void;
}

function getTripPath(track: TripTrack): [number, number, number][] {
    return track.path;
}

function getTripTimestamps(track: TripTrack): number[] {
    return track.timestamps;
}

let activePalette = paperTheme.trailPalette;

const getTrailColor = (track: TripTrack): readonly [number, number, number] =>
    trailColor(track.icao24, activePalette);

export function isTripTrack(value: unknown): value is TripTrack {
    if (typeof value !== 'object' || value === null) return false;
    if (!('icao24' in value) || !('callsign' in value) || !('path' in value)) {
        return false;
    }
    const track = value as { icao24: unknown; callsign: unknown; path: unknown };
    return (
        typeof track.icao24 === 'string' &&
        typeof track.callsign === 'string' &&
        Array.isArray(track.path)
    );
}

/**
 * TripsLayer descriptor for the current frame. `currentTime` is the only
 * value that changes at 60Hz; path geometry stays referentially stable
 * between 1Hz samples.
 */
export function buildTrailLayer({
    tracks,
    currentTime,
    theme,
    onClickTrack,
}: BuildTrailLayerParams) {
    activePalette = theme.trailPalette;
    return new TripsLayer<TripTrack>({
        id: 'aircraft-trails',
        data: tracks,
        getPath: getTripPath,
        getTimestamps: getTripTimestamps,
        getColor: getTrailColor,
        updateTriggers: { getColor: theme.mapStyle },
        currentTime,
        trailLength: TRAIL_LENGTH_SECONDS,
        fadeTrail: true,
        widthUnits: 'pixels',
        getWidth: theme.trailWidth,
        jointRounded: true,
        capRounded: true,
        pickable: true,
        opacity: 0.9,
        positionFormat: 'XYZ',
        parameters: { depthCompare: 'always' },
        onClick: (info: PickingInfo) => {
            if (isTripTrack(info.object)) onClickTrack(info.object);
        },
    });
}
