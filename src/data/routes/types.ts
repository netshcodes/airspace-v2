export interface RouteAirport {
    readonly icao: string;
    readonly iata: string | null;
    readonly name: string;
    readonly lon: number;
    readonly lat: number;
}

export type FlightRoute =
    | {
          readonly kind: 'known';
          readonly callsign: string;
          readonly origin: RouteAirport;
          readonly destination: RouteAirport;
      }
    | { readonly kind: 'unknown'; readonly callsign: string };

export type SelectedRouteState =
    | { readonly kind: 'idle' }
    | { readonly kind: 'loading'; readonly callsign: string }
    | FlightRoute;
