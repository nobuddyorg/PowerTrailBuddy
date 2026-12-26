import {
  expect,
  type BrowserContext,
  type Download,
  type Locator,
  type Page,
} from '@playwright/test';

export type PageProblems = {
  errors: string[];
  console: string[];
  cspViolations: string[];
};

// A page may be watched twice (a spec plus the automatic fixture); each watcher needs its own binding name.
let cspReporters = 0;

/** Call before the first navigation -- listeners attached later miss everything from page load. */
export async function collectPageProblems(page: Page): Promise<PageProblems> {
  const problems: PageProblems = { errors: [], console: [], cspViolations: [] };
  page.on('pageerror', (error) => problems.errors.push(String(error.stack)));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // A tile or route the server failed to send is its outage, not the app's error; the fakes fail only when asked.
    if (TILE_HOST.test(message.location().url)) return;
    // Firefox reports a CORS tile that failed as a CORS error naming the tile, not at the tile's location.
    if (TILE_IN_TEXT.test(message.text())) return;
    if (ROUTER_HOST.test(message.location().url)) return;
    problems.console.push(message.text());
  });
  // Chromium reports a blocked eval only through this event, never on the console as Firefox does.
  const reporter = `reportCspViolation${++cspReporters}`;
  await page.exposeFunction(reporter, (violation: string) =>
    problems.cspViolations.push(violation),
  );
  await page.addInitScript((name) => {
    const report = (
      window as unknown as Record<string, (text: string) => void>
    )[name];
    document.addEventListener('securitypolicyviolation', (event) =>
      report(`${event.violatedDirective} ${event.sourceFile}`),
    );
  }, reporter);
  return problems;
}

/** Console errors and CSP violations are held to the same standard as thrown errors. */
export function expectNoPageProblems(problems: PageProblems) {
  expect(problems.errors, 'uncaught errors').toEqual([]);
  expect(problems.console, 'console errors').toEqual([]);
  expect(problems.cspViolations, 'CSP violations').toEqual([]);
}

// The smallest valid PNG: one transparent pixel.
const BLANK_TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

const TILE_HOST = /^https:\/\/([a-z]\.)?tile\.openstreetmap\.org\//;
const TILE_IN_TEXT = /https:\/\/([a-z]\.)?tile\.openstreetmap\.org\//;

/** Answers every OpenStreetMap tile request with a blank tile, so no test reaches a third party; on the context, which in Chromium also routes the worker's requests. */
export async function fakeMapTiles(page: Page) {
  await page.context().route(TILE_HOST, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      // The map loads tiles with CORS, as the real tile server allows.
      headers: { 'access-control-allow-origin': '*' },
      body: BLANK_TILE,
    }),
  );
}

/** The tile server down: every tile request fails, as with no connection to it. */
export async function failMapTiles(page: Page) {
  await page
    .context()
    .route(TILE_HOST, (route) => route.abort('connectionfailed'));
}

/** The tile server on one bar of signal: every tile request neither answers nor fails until the context closes. */
export async function hangMapTiles(page: Page) {
  await page.context().route(TILE_HOST, () => {});
}

/** Every request the context's pages and workers made that left the origin under test, tiles excepted, and the router where a spec allows it. */
export function collectForeignRequests(
  context: BrowserContext,
  { origin, allowRouter }: { origin: string; allowRouter: boolean },
): string[] {
  const foreign: string[] = [];
  context.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (TILE_HOST.test(url)) return;
    if (allowRouter && ROUTER_HOST.test(url)) return;
    if (new URL(url).origin !== origin) foreign.push(url);
  });
  return foreign;
}

const ROUTER_HOST = /^https:\/\/routing\.openstreetmap\.de\//;

const METERS_PER_DEGREE = 111_195;

type Point = { latitude: number; longitude: number };

function metersBetween(a: Point, b: Point): number {
  const north = (b.latitude - a.latitude) * METERS_PER_DEGREE;
  const east =
    (b.longitude - a.longitude) *
    METERS_PER_DEGREE *
    Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(north, east);
}

/** Answers the routing server's table requests itself: 1.2 times the straight line, and no path across `barrierLongitude`, every cache right on a path. */
export async function fakeRouter(
  page: Page,
  {
    barrierLongitude,
    failing = false,
  }: { barrierLongitude: number; failing?: boolean },
): Promise<string[]> {
  const asked: string[] = [];
  await page.route(ROUTER_HOST, (route) => {
    const url = route.request().url();
    asked.push(url);
    if (failing)
      return route.fulfill({
        status: 503,
        headers: { 'access-control-allow-origin': '*' },
        body: 'Unavailable',
      });
    const path = new URL(url).pathname;
    const points: Point[] = path
      .slice(path.lastIndexOf('/') + 1)
      .split(';')
      .map((pair) => {
        const [longitude, latitude] = pair.split(',').map(Number);
        return { latitude, longitude };
      });
    const west = (point: Point) => point.longitude < barrierLongitude;
    const distances = points.map((from) =>
      points.map((to) =>
        west(from) === west(to) ? metersBetween(from, to) * 1.2 : null,
      ),
    );
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        code: 'Ok',
        distances,
        sources: points.map(() => ({ distance: 0 })),
      }),
    });
  });
  return asked;
}

/** The document's scroll width beside the window's client width, for a sideways-scroll check. */
export async function documentWidths(page: Page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
}

/** Answers from the local fake, never from a server: a fulfilled route has no server address. The context's, so the worker's own tile requests count. */
export function collectTileResponses(page: Page): { fromNetwork: boolean }[] {
  const tiles: { fromNetwork: boolean }[] = [];
  page.context().on('response', (response) => {
    if (!TILE_HOST.test(response.url())) return;
    void response.serverAddr().then((address) => {
      tiles.push({ fromNetwork: address !== null });
    });
  });
  return tiles;
}

/** The zoom level of every tile the context asked for, in order; a tile's URL is `{z}/{x}/{y}.png`. */
export function collectTileLevels(page: Page): number[] {
  const levels: number[] = [];
  page.context().on('request', (request) => {
    if (!TILE_HOST.test(request.url())) return;
    levels.push(Number(new URL(request.url()).pathname.split('/')[1]));
  });
  return levels;
}

type Position = { latitude: number; longitude: number };

/** Puts the device at `position`, a few metres accurate, then grants the location permission. */
export async function placeDevice(context: BrowserContext, position: Position) {
  // Fix first, as on a real phone: Firefox's emulation never delivers a later fix to a watch whose first try failed.
  await moveDevice(context, position);
  await context.grantPermissions(['geolocation']);
}

/** Both engines' protocol grants the listed permissions and denies every other, so an empty list is a refusal. */
export async function denyLocation(context: BrowserContext) {
  await context.grantPermissions([]);
}

export async function moveDevice(context: BrowserContext, position: Position) {
  await context.setGeolocation({ ...position, accuracy: 5 });
}

/** A download's bytes, read from where the browser saved it. */
export async function downloadedBytes(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** Chromium's install offer, which no headless run fires by itself; its prompt() marks `<html data-install-prompted>`. */
export async function offerInstall(page: Page) {
  await page.evaluate(() => {
    const offer = Object.assign(
      new Event('beforeinstallprompt', { cancelable: true }),
      {
        prompt: () => {
          document.documentElement.dataset.installPrompted = 'yes';
          return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      },
    );
    window.dispatchEvent(offer);
  });
}

/** What an iPhone's browser tab says of itself, for every later page load. */
export async function pretendIPhoneTab(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { value: false });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
  });
}

/** Makes every view that formats a number throw until the next page load, as an unforeseen value in the data would. */
export async function breakNumberFormatting(page: Page) {
  await page.evaluate(() => {
    Intl.NumberFormat = function NumberFormat() {
      throw new RangeError('broken on purpose');
    } as unknown as typeof Intl.NumberFormat;
  });
}

/** Goes back to a window left open; headless browsers never hide one behind another, so it is told that it is visible. */
export async function lookAt(page: Page) {
  await page.bringToFront();
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
}

/** Why an offline test is Chromium-only: Playwright drives service workers there alone (its docs), and its Firefox offline mode fails a navigation before the worker sees it. */
export const SW_ONLY_IN_CHROMIUM =
  'offline through the service worker is only emulated in Chromium';

/** Why a walk under the worker is Chromium-only: Playwright routes no request a Firefox worker makes itself, so the walk's moving map logs the worker's failed tile loads. */
export const WORKER_MAP_ONLY_IN_CHROMIUM =
  'a moving map under the service worker is only routed in Chromium';

/** Makes every file the page reads from now on wait, as a large one would, until the returned function is called. */
export async function holdFileReads(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    const released = new Promise((resolve) => {
      window.addEventListener('release-file-reads', resolve, { once: true });
    });
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      await released;
      return read.call(this);
    };
  });
  return () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event('release-file-reads'));
    });
}

/** Stops the page's clock at `isoMoment` for every later page load; timers keep running. */
export async function setClock(page: Page, isoMoment: string) {
  await page.clock.setFixedTime(isoMoment);
}

/** Why Back is only tested where a page can watch for it: elsewhere the browser keeps it for itself, and the app adds nothing. */
export const NEEDS_CLOSE_WATCHERS = 'this browser has no close watchers';

export async function hasCloseWatchers(page: Page): Promise<boolean> {
  return page.evaluate(() => 'CloseWatcher' in window);
}

/** Android's Back, which Playwright cannot press: a close request like Escape's, but one no key event tells the page of. */
export async function pressSystemBack(page: Page) {
  await page.evaluate(() =>
    window.addEventListener(
      'keydown',
      (event) => event.stopImmediatePropagation(),
      { capture: true, once: true },
    ),
  );
  await page.keyboard.press('Escape');
}

/** The heights of a full desktop window and a small laptop's, whose compact layout is for a mouse only. */
export function desktopHeights(isMobile: boolean): number[] {
  return isMobile ? [720] : [720, 641];
}

/** That the controls stand side by side: their top edges on one line, to the pixel. */
export async function expectInOneRow(controls: Locator[]) {
  const boxes = await Promise.all(
    controls.map((control) => control.boundingBox()),
  );
  const tops = boxes.map((box) => Math.round(box!.y));
  expect(tops).toEqual(tops.map(() => tops[0]));
}
