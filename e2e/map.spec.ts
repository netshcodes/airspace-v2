import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('airspace-feed-mode', 'demo');
    });
});

test('search selects a matching flight and reports a miss', async ({ page }) => {
    const upstream: string[] = [];
    page.on('request', (request) => {
        const url = request.url();
        if (url.includes('adsb.lol') || url.includes('/api/aircraft') || url.includes('/api/route')) {
            upstream.push(url);
        }
    });
    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();

    const search = page.getByRole('searchbox', { name: 'Search flights' });
    await search.fill('UA1515');
    await search.press('Enter');
    await expect(page.getByText('UAL1515')).toBeVisible();
    await expect(page.getByText('Route unknown')).toBeVisible();

    await search.fill('ZZ9999');
    await search.press('Enter');
    await expect(page.getByText('Flight not found')).toBeVisible();
    await expect(page.getByText('Search only covers aircraft in the current feed.')).toBeVisible();
    await search.press('Escape');
    await expect(page.getByText('Flight not found')).toHaveCount(0);
    expect(upstream).toEqual([]);
});

test('live toggle shows the quota note, and a rate limit returns to demo', async ({ page }) => {
    let liveCalls = 0;
    await page.route('**/api/aircraft**', async (route) => {
        liveCalls += 1;
        if (liveCalls === 1) {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                    source: 'adsb.lol',
                    fetchedAtMs: 1_000,
                    observedAtMs: 1_000,
                    skippedCount: 0,
                    aircraft: [
                        {
                            icao24: 'abc123',
                            callsign: 'TST100',
                            lon: -80.84,
                            lat: 35.22,
                            altitudeMeters: 1000,
                            velocityMps: 200,
                            headingDeg: 90,
                            onGround: false,
                        },
                    ],
                }),
            });
            return;
        }
        await route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({
                error: 'rate_limited',
                message: 'adsb.lol responded HTTP 429',
            }),
        });
    });

    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();
    await page.getByRole('button', { name: 'Live data' }).click();
    await expect(
        page.getByText('Live data from adsb.lol, limited to 500 requests per day per IP'),
    ).toBeVisible();
    await expect(page.getByText(/Switched to Demo because adsb.lol hit its rate limit/)).toBeVisible({
        timeout: 20_000,
    });
    await expect(page.getByRole('button', { name: 'Demo data' })).toHaveAttribute('aria-pressed', 'true');
});

test('locate centers the map when geolocation is allowed', async ({ page }) => {
    await page.addInitScript(() => {
        navigator.geolocation.getCurrentPosition = (success) => {
            window.setTimeout(() => {
                success({
                    coords: {
                        latitude: 35.2271,
                        longitude: -80.8431,
                        accuracy: 20,
                        altitude: null,
                        altitudeAccuracy: null,
                        heading: null,
                        speed: null,
                        toJSON() {
                            return {};
                        },
                    },
                    timestamp: Date.now(),
                    toJSON() {
                        return {};
                    },
                });
            }, 400);
        };
    });
    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();
    await page.getByRole('button', { name: 'Locate me' }).click();
    await expect(page.getByRole('button', { name: 'Locate me' })).toHaveText('Locating…');
    await expect(page.getByText('Centered on your location')).toBeVisible();
});

test('locate says access is off when geolocation is denied', async ({ page }) => {
    await page.addInitScript(() => {
        navigator.geolocation.getCurrentPosition = (_success, error) => {
            error?.({
                code: 1,
                PERMISSION_DENIED: 1,
                POSITION_UNAVAILABLE: 2,
                TIMEOUT: 3,
                message: 'denied',
            });
        };
    });
    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();
    await selectFlight(page, 'UA1515');
    const panel = flightPanel(page);
    await expect(panel).toBeVisible();
    await armCameraProbe(page);
    await expect.poll(async () => Number.isFinite((await readCamera(page)).lat)).toBe(true);
    const before = await readCamera(page);
    await page.getByRole('button', { name: 'Locate me' }).click();
    await expect(page.getByText('Location access is off.')).toBeVisible();
    await expect(panel).toBeVisible();
    await page.waitForTimeout(800);
    const after = await readCamera(page);
    expect(Math.abs(after.lat - before.lat)).toBeLessThan(0.5);
    expect(Math.abs(after.lon - before.lon)).toBeLessThan(0.5);
});

test('locate offers zoom out when no flights are nearby', async ({ page }) => {
    await page.addInitScript(() => {
        navigator.geolocation.getCurrentPosition = (success) => {
            success({
                coords: {
                    latitude: -48,
                    longitude: -140,
                    accuracy: 20,
                    altitude: null,
                    altitudeAccuracy: null,
                    heading: null,
                    speed: null,
                    toJSON() {
                        return {};
                    },
                },
                timestamp: Date.now(),
                toJSON() {
                    return {};
                },
            });
        };
    });
    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();
    await page.getByRole('button', { name: 'Locate me' }).click();
    await expect(page.getByText('No flights nearby')).toBeVisible();
    await page.getByRole('button', { name: 'Zoom out to find flights' }).click();
    await expect(page.getByText('No flights nearby')).toHaveCount(0, { timeout: 25_000 });
});

test('locate me drops a followed flight and stays on the user', async ({ page }) => {
    await page.addInitScript(() => {
        navigator.geolocation.getCurrentPosition = (success) => {
            success({
                coords: {
                    latitude: 47.6062,
                    longitude: -122.3321,
                    accuracy: 20,
                    altitude: null,
                    altitudeAccuracy: null,
                    heading: null,
                    speed: null,
                    toJSON() {
                        return {};
                    },
                },
                timestamp: Date.now(),
                toJSON() {
                    return {};
                },
            });
        };
    });
    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();
    await selectFlight(page, 'UA1515');
    const panel = flightPanel(page);
    await expect(panel).toBeVisible();
    await armCameraProbe(page);
    await page.getByRole('button', { name: 'Locate me' }).click();
    await expect(panel).toBeHidden();
    await expect(page.getByText(/Centered on your location|No flights nearby/)).toBeVisible();
    await expect
        .poll(async () => {
            const center = await readCamera(page);
            return (
                Math.abs(center.lat - 47.6062) < 0.5 &&
                Math.abs(center.lon - -122.3321) < 0.5
            );
        }, { timeout: 8_000 })
        .toBe(true);
    await page.waitForTimeout(2_000);
    const center = await readCamera(page);
    expect(center.lat).toBeCloseTo(47.6062, 0);
    expect(center.lon).toBeCloseTo(-122.3321, 0);
    expect(Math.abs(center.lat - 38.09)).toBeGreaterThan(4);
});

test('flight details dock opens, closes, and dismisses with Escape', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/Offline snapshot/)).toBeVisible();
    await selectFlight(page, 'UA1515');
    const panel = flightPanel(page);
    await expect(panel).toBeVisible();
    await expect(panel.getByText(/United/i)).toBeVisible();
    await expect(panel.getByText('Demo')).toBeVisible();
    await expect(panel.getByText('Altitude')).toBeVisible();
    await expect(panel.getByText('Ground speed')).toBeVisible();
    await expect(panel.getByText('Heading')).toBeVisible();
    await expect(panel.getByText('Vertical rate')).toBeVisible();

    await panel.getByRole('button', { name: 'Close aircraft details' }).click();
    await expect(panel).toBeHidden();

    await selectFlight(page, 'UA1515');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Close aircraft details' }).focus();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
});

function flightPanel(page: import('@playwright/test').Page) {
    return page.getByRole('complementary', { name: 'Flight details' });
}

async function selectFlight(page: import('@playwright/test').Page, query: string) {
    const search = page.getByRole('searchbox', { name: 'Search flights' });
    await search.fill(query);
    await search.press('Enter');
}

async function armCameraProbe(page: import('@playwright/test').Page) {
    await page.evaluate(() => {
        (window as Window & { __airspaceProbe?: boolean }).__airspaceProbe = true;
    });
}

async function readCamera(page: import('@playwright/test').Page) {
    return page.evaluate(() => {
        const center = (window as Window & {
            __airspaceCenter?: { lon: number; lat: number };
        }).__airspaceCenter;
        if (!center) return { lon: Number.NaN, lat: Number.NaN };
        return center;
    });
}
