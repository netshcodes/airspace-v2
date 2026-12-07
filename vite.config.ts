/// <reference types="vitest/config" />
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';
import { AircraftProxy } from './server/aircraftProxy';
import { RouteProxy } from './server/routeProxy';
import { adsbLolUpstream } from './src/data/feeds/adsbLol';
import { LIVE_POLL_INTERVAL_MS } from './src/data/feeds/constants';

/**
 * Vite middleware keeps the upstream request on the dev machine. `vite preview`
 * gets the same route; a static host does not, and the client falls back to
 * the snapshot. There is no separate serverless function because this app has
 * no deploy target yet.
 */
function aircraftProxyPlugin(): Plugin {
    const apiKey = process.env.ADSB_LOL_API_KEY;
    const proxy = new AircraftProxy({
        upstream: adsbLolUpstream,
        fetchImpl: globalThis.fetch,
        minIntervalMs: LIVE_POLL_INTERVAL_MS,
        cacheTtlMs: LIVE_POLL_INTERVAL_MS,
        now: () => Date.now(),
        ...(apiKey ? { apiKey } : {}),
    });
    const routes = new RouteProxy({
        fetchImpl: globalThis.fetch,
        now: () => Date.now(),
        ...(apiKey ? { apiKey } : {}),
    });

    const attach = (server: ViteDevServer | PreviewServer) => {
        server.middlewares.use((req, res, next) => {
            const url = req.url ?? '';
            if (!url.startsWith('/api/aircraft') && !url.startsWith('/api/route')) {
                next();
                return;
            }

            void (async () => {
                try {
                    const parsed = new URL(url, 'http://localhost');
                    const result = url.startsWith('/api/route')
                        ? await routes.handle(parsed)
                        : await proxy.handle(parsed);
                    if (result.status >= 500) {
                        const message =
                            typeof result.body === 'object' &&
                            result.body !== null &&
                            'message' in result.body &&
                            typeof result.body.message === 'string'
                                ? result.body.message
                                : 'upstream failed';
                        console.warn(`[airspace] aircraft proxy ${result.status}: ${message}`);
                    }
                    res.statusCode = result.status;
                    res.setHeader('content-type', 'application/json; charset=utf-8');
                    res.setHeader('cache-control', 'no-store');
                    for (const [key, value] of Object.entries(result.headers)) {
                        res.setHeader(key, value);
                    }
                    res.end(JSON.stringify(result.body));
                } catch (error: unknown) {
                    res.statusCode = 500;
                    res.setHeader('content-type', 'application/json; charset=utf-8');
                    res.end(
                        JSON.stringify({
                            error: 'proxy_failed',
                            message: error instanceof Error ? error.message : 'Proxy failed',
                        }),
                    );
                }
            })();
        });
    };

    return {
        name: 'airspace-aircraft-proxy',
        configureServer: attach,
        configurePreviewServer: attach,
    };
}

export default defineConfig({
    plugins: [react(), aircraftProxyPlugin()],
    test: {
        exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    },
});
