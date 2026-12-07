import { IATA_TO_ICAO } from './airlines';

/**
 * Search strings the user might mean. IATA flight numbers for major carriers
 * (`UA123`) are expanded to the ICAO callsign (`UAL123`). Other text is kept
 * as a raw callsign.
 */
export function flightQueryCandidates(input: string): readonly string[] {
    const raw = input.trim().toUpperCase().replace(/\s+/g, '');
    if (raw.length === 0) return [];

    const iata = raw.match(/^([A-Z0-9]{2})(\d+[A-Z]?)$/);
    const prefix = iata?.[1];
    const suffix = iata?.[2];
    const icao = prefix ? IATA_TO_ICAO[prefix] : undefined;
    if (icao && suffix) {
        const expanded = `${icao}${suffix}`;
        return expanded === raw ? [raw] : [expanded, raw];
    }
    return [raw];
}

/** First callsign in `callsigns` that equals a candidate, preserving callsign casing. */
export function matchCallsign(
    callsigns: readonly string[],
    query: string,
): string | null {
    const candidates = flightQueryCandidates(query);
    for (const candidate of candidates) {
        const found = callsigns.find(
            (callsign) => callsign.trim().toUpperCase() === candidate,
        );
        if (found) return found;
    }
    return null;
}
