import { useState } from 'react';
import type { AirspaceController } from '../../engine/airspaceController';
import { readAircraftTelemetry } from '../AirspaceMap/utils';
import { paperTheme } from '../MapChrome/themes';
import { useUiStore } from '../../store/uiStore';

const NOT_FOUND = 'Flight not found. Search only covers aircraft in the current feed.';

export function FlightSearch({ controller }: { readonly controller: AirspaceController }) {
    const [query, setQuery] = useState('');
    const [message, setMessage] = useState<string | null>(null);
    const theme = paperTheme;

    const submit = () => {
        const found = controller.findByQuery(query);
        const telemetry = found
            ? readAircraftTelemetry(controller.getBuffers(), found.index)
            : null;
        if (!found || !telemetry) {
            setMessage(NOT_FOUND);
            return;
        }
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
            role="search"
            onSubmit={(event) => {
                event.preventDefault();
                submit();
            }}
            style={{
                position: 'absolute',
                top: 16,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 340,
                maxWidth: 'calc(100vw - 32px)',
                zIndex: 13,
            }}
        >
            <input
                role="searchbox"
                aria-label="Search flights"
                value={query}
                placeholder="UA123, UAL123, or a callsign"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                        setQuery('');
                        setMessage(null);
                    }
                }}
                style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    borderRadius: 999,
                    border: `1px solid ${theme.ui.border}`,
                    background: theme.ui.panel,
                    color: theme.ui.text,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 13,
                    outline: 'none',
                }}
            />
            {message ? (
                <p
                    role="status"
                    style={{
                        margin: '8px 0 0',
                        padding: '8px 12px',
                        borderRadius: 10,
                        background: theme.ui.panel,
                        border: `1px solid ${theme.ui.border}`,
                        color: theme.ui.text,
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        fontSize: 12,
                        lineHeight: 1.4,
                    }}
                >
                    {message}
                </p>
            ) : null}
        </form>
    );
}
