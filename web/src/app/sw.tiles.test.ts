import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hangingFetch, installCaches, loadWorker } from './sw.test-support';
import { type FakeCacheStorage } from './data/cacheStorage.test-support';

const TILE_CACHE = 'powertrailbuddy-tiles';
const TILE = 'https://tile.openstreetmap.org/12/2200/1343.png';
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 0, 15);

let fake: FakeCacheStorage;

beforeEach(() => {
  fake = installCaches();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tileUrl = (index: number) =>
  `https://tile.openstreetmap.org/18/${index}/0.png`;

function tileResponse(body: string) {
  return new Response(body, { headers: { 'content-type': 'image/png' } });
}

function serveTiles(answer: (url: string) => Response) {
  const fetch = vi.fn(async (request: Request) => answer(request.url));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function goOffline() {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
}

/** One tile the map asks for; `settled` waits for all the work the worker was asked to stay alive for. */
async function viewTile({
  url = TILE,
  now = NOW,
  worker = loadWorker().worker,
} = {}) {
  const work: Promise<unknown>[] = [];
  const response = await worker.tileFirst(new Request(url), {
    now,
    waitUntil: (promise) => work.push(promise),
  });
  return {
    response,
    settled: async () => {
      // The refresh adds the storing while it is waited for, which this loop picks up.
      for (const promise of work) await promise;
    },
  };
}

async function viewAndKeep(url: string, body: string, now = NOW) {
  serveTiles(() => tileResponse(body));
  await (await viewTile({ url, now })).settled();
}

async function keptBody(url = TILE) {
  return (await caches.match(url))?.text();
}

describe('tileFirst', () => {
  it('keeps a tile it fetched, in a cache of its own that outlives builds', async () => {
    serveTiles(() => tileResponse('fresh'));

    const { response, settled } = await viewTile();

    expect(await response.text()).toBe('fresh');
    await settled();
    expect(fake.urls(TILE_CACHE)).toEqual([TILE]);
    const kept = await caches.match(TILE);
    expect(await kept?.text()).toBe('fresh');
    expect(kept?.headers.get('content-type')).toBe('image/png');
  });

  it('answers a kept tile without touching the network', async () => {
    await viewAndKeep(TILE, 'kept');
    const fetch = serveTiles(() => tileResponse('new'));

    const { response } = await viewTile({ now: NOW + DAY_MS });

    expect(await response.text()).toBe('kept');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows a tile a week old, and fetches it again behind that for the next view', async () => {
    expect(loadWorker().worker.MAX_TILE_AGE_MS).toBe(7 * DAY_MS);
    await viewAndKeep(TILE, 'old');
    const fetch = serveTiles(() => tileResponse('new'));

    const justFresh = await viewTile({ now: NOW + 7 * DAY_MS - 1 });
    expect(await justFresh.response.text()).toBe('old');
    expect(fetch).not.toHaveBeenCalled();

    const { response, settled } = await viewTile({ now: NOW + 7 * DAY_MS });
    expect(await response.text()).toBe('old');
    await settled();
    expect(await keptBody()).toBe('new');

    const nextView = await viewTile({ now: NOW + 8 * DAY_MS });
    expect(await nextView.response.text()).toBe('new');
    expect(fetch).toHaveBeenCalledOnce();
  });

  // One bar in the woods: a trail planned eight days ago still has its map at once.
  it('shows a tile past its age at once while the network neither answers nor fails', async () => {
    await viewAndKeep(TILE, 'old');
    const network = hangingFetch();

    const { response, settled } = await viewTile({ now: NOW + 8 * DAY_MS });

    expect(await response.text()).toBe('old');
    expect(network.fetch).toHaveBeenCalledOnce();
    network.answer(tileResponse('late'));
    await settled();
    expect(await keptBody()).toBe('late');
  });

  it('shows a tile past its age, and keeps it, when the network is gone', async () => {
    await viewAndKeep(TILE, 'old');
    goOffline();

    const { response, settled } = await viewTile({ now: NOW + 30 * DAY_MS });

    expect(await response.text()).toBe('old');
    await settled();
    expect(await keptBody()).toBe('old');
  });

  it('shows a tile past its age when the tile server refuses, and keeps no refusal', async () => {
    await viewAndKeep(TILE, 'old');
    serveTiles(() => new Response('busy', { status: 429 }));

    const { response, settled } = await viewTile({ now: NOW + 30 * DAY_MS });

    expect(await response.text()).toBe('old');
    await settled();
    expect(await keptBody()).toBe('old');
  });

  it.each([
    ['the type the tile server sent', 'image/webp', 'image/webp'],
    ['a PNG type when the server sent none', '', 'image/png'],
  ])('keeps a tile with %s', async (_, sent, kept) => {
    serveTiles(() => new Response(new Blob(['tile'], { type: sent })));

    await (await viewTile()).settled();

    expect((await caches.match(TILE))?.headers.get('content-type')).toBe(kept);
  });

  it('passes a refusal on, keeping nothing, when no tile is kept', async () => {
    serveTiles(() => new Response('missing', { status: 404 }));

    const { response, settled } = await viewTile();

    expect(response.status).toBe(404);
    await settled();
    expect(fake.urls(TILE_CACHE)).toEqual([]);
  });

  it('answers an error status, not a failed fetch, offline with no tile kept', async () => {
    goOffline();

    const { response } = await viewTile();

    expect(response.status).toBe(504);
    expect(response.statusText).toBe('Offline');
    expect(await response.text()).toBe('');
  });
});

describe('the size of the tile cache', () => {
  it('keeps at most 5,000 tiles, dropping the oldest first', async () => {
    const { worker } = loadWorker();
    expect(worker.MAX_TILES).toBe(5000);
    const cache = await caches.open(TILE_CACHE);
    const urls = [0, 1, 2, 3, 4].map(tileUrl);
    for (const url of urls) await cache.put(url, tileResponse(url));

    await worker.evictOldTiles(cache, 3);

    expect(fake.urls(TILE_CACHE)).toEqual(urls.slice(2));
    await worker.evictOldTiles(cache, 3);
    expect(fake.urls(TILE_CACHE)).toEqual(urls.slice(2));
  });

  it('drops the oldest tile when keeping one more would pass the cap', async () => {
    const { worker } = loadWorker();
    const cache = await caches.open(TILE_CACHE);
    const kept = Array.from({ length: worker.MAX_TILES }, (_, index) =>
      tileUrl(index),
    );
    for (const url of kept) await cache.put(url, tileResponse(url));

    await viewAndKeep(TILE, 'new');

    expect(fake.urls(TILE_CACHE)).toEqual([...kept.slice(1), TILE]);
  });

  it('lists the tiles to trim them on the first a worker keeps and every hundredth after', async () => {
    const { worker } = loadWorker();
    const cache = await caches.open(TILE_CACHE);
    const listed = vi.spyOn(cache, 'keys');
    vi.spyOn(caches, 'open').mockResolvedValue(cache);
    serveTiles(tileResponse);
    // All at once, as a screenful is.
    const keepTiles = async (from: number, to: number) => {
      const views = await Promise.all(
        Array.from({ length: to - from }, (_, index) =>
          viewTile({ url: tileUrl(from + index), worker }),
        ),
      );
      await Promise.all(views.map(({ settled }) => settled()));
    };

    await keepTiles(0, 1);
    expect(listed).toHaveBeenCalledTimes(1);
    await keepTiles(1, 100);
    expect(listed).toHaveBeenCalledTimes(1);
    await keepTiles(100, 101);
    expect(listed).toHaveBeenCalledTimes(2);
  });

  /** `count` kept tiles in a cache that from then on refuses every write with `errorName`. */
  async function fullCache(count: number, errorName: string) {
    const cache = await caches.open(TILE_CACHE);
    const kept = Array.from({ length: count }, (_, index) => tileUrl(index));
    for (const url of kept) await cache.put(url, tileResponse(url));
    vi.spyOn(cache, 'put').mockRejectedValue(new DOMException('', errorName));
    vi.spyOn(caches, 'open').mockResolvedValue(cache);
    return { cache, kept };
  }

  // The tiles share one quota with the caches and the walk; a whole screenful is refused at once.
  it('gives up the older half of the tiles, once, when the storage is full', async () => {
    const { cache, kept } = await fullCache(11, 'QuotaExceededError');
    // The first listing answers before the others, which would then halve what the first one left.
    const listTiles = cache.keys.bind(cache);
    let listings = 0;
    vi.spyOn(cache, 'keys').mockImplementation(async () => {
      listings += 1;
      const isLate = listings > 1 && listings <= 24;
      if (isLate) await new Promise((resolve) => setTimeout(resolve, 5));
      return listTiles();
    });
    const { worker } = loadWorker();
    serveTiles(() => tileResponse('new'));

    const views = await Promise.all(
      Array.from({ length: 24 }, (_, index) =>
        viewTile({ url: tileUrl(1000 + index), worker }),
      ),
    );
    await Promise.all(views.map(({ settled }) => settled()));

    expect(await views[23].response.text()).toBe('new');
    expect(fake.urls(TILE_CACHE)).toEqual(kept.slice(6));
    await (await viewTile({ worker })).settled();
    expect(fake.urls(TILE_CACHE)).toEqual(kept.slice(6));
  });

  it('gives up no tile for one it cannot keep for another reason', async () => {
    const { kept } = await fullCache(4, 'AbortError');
    serveTiles(() => tileResponse('new'));

    const { response, settled } = await viewTile();
    await settled();

    expect(await response.text()).toBe('new');
    expect(fake.urls(TILE_CACHE)).toEqual(kept);
  });

  it('counts a tile fetched again as new, so it is the last to go', async () => {
    await viewAndKeep(tileUrl(0), 'a');
    await viewAndKeep(tileUrl(1), 'b');
    await viewAndKeep(tileUrl(0), 'a2', NOW + 8 * DAY_MS);

    expect(fake.urls(TILE_CACHE)).toEqual([tileUrl(1), tileUrl(0)]);
  });
});
