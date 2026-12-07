import { useState } from 'react';
import type { AirspaceController } from '../../engine/airspaceController';
import { readAircraftTelemetry } from '../AirspaceMap/utils';
import { useUiStore } from '../../store/uiStore';

const NOT_FOUND = 'Flight not found. Search only covers aircraft in the current feed.';

export function FlightSearch({ controller }: { readonly controller: AirspaceController }) {
    const [query, setQuery] = useState('');
    const [message, setMessage] = useState<string | null>(null);

    const submit = () => {
        const found = controller.findByQuery(query);
        const base = found
            ? readAircraftTelemetry(controller.getBuffers(), found.index)
            : null;
        if (!found || !base) {
            setMessage(NOT_FOUND);
            return;
        }
        const telemetry = {
            ...base,
            verticalRateMps: controller.getVerticalRate(found.index),
        };
        setMessage(null);
        useUiStore.getState().setSelection({
            kind: 'selected',
            index: found.index,
            meta: found.meta,
            isFollowing: true,
            telemetry,
        });
    };

    return (
        <form
            className="hud hud-search"
            role="search"
            onPointerDown={(event) => event.stopPropagation()}
            onSubmit={(event) => {
                event.preventDefault();
                submit();
            }}
        >
            <input
                className="bracket"
                role="searchbox"
                aria-label="Search flights"
                value={query}
                placeholder="UA123, UAL123, or a callsign"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== 'Escape') return;
                    event.stopPropagation();
                    if (query.length > 0 || message) {
                        setQuery('');
                        setMessage(null);
                        return;
                    }
                    useUiStore.getState().setSelection({ kind: 'none' });
                }}
            />
            {message ? (
                <p role="status" className="hud-note bracket">
                    {message}
                </p>
            ) : null}
        </form>
    );
}
