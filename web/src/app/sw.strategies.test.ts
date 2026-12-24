import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  hangingFetch,
  installCaches,
  loadWorker,
  ORIGIN,
} from './sw.test-support';

const SHELL_CACHE = 'powertrailbuddy-shell-b1';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('cacheFirst', () => {
  const asset = `${ORIGIN}/PowerTrailBuddy/_next/static/chunks/1.js`;

  it.each([SHELL_CACHE, 'powertrailbuddy-shell-b0'])(
    'answers from a shell cache of this app (%s) without touching the network',
    async (cacheName) => {
      const fake = installCaches();
      await fake.storage.open('powertrailbuddy-shell-empty');
      await (
        await fake.storage.open(cacheName)
      ).put(asset, new Response('cached'));
      const fetch = vi.fn();
      vi.stubGlobal('fetch', fetch);
      const { worker } = loadWorker();

      const response = await worker.cacheFirst(new Request(asset));

      expect(await response.text()).toBe('cached');
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  // Every project page of an account shares one github.io origin, and so one Cache Storage.
  it("never answers from another app's cache, or from this app's other caches", async () => {
    const fake = installCaches();
    await fake.storage.open(SHELL_CACHE);
    for (const cacheName of [
      'collectionbuddy-shell-1',
      'powertrailbuddy-tiles',
      'powertrailbuddy-shared-files',
    ]) {
      await (
        await fake.storage.open(cacheName)
      ).put(asset, new Response('planted'));
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('fresh')),
    );
    const { worker } = loadWorker();

    const response = await worker.cacheFirst(new Request(asset));

    expect(await response.text()).toBe('fresh');
  });

  it("fetches a miss and keeps it in this build's cache", async () => {
    const fake = installCaches();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('fresh')),
    );
    const { worker } = loadWorker();

    const response = await worker.cacheFirst(new Request(asset));

    expect(await response.text()).toBe('fresh');
    await vi.waitFor(() => expect(fake.urls(SHELL_CACHE)).toEqual([asset]));
  });

  it('never keeps a failed response', async () => {
    const fake = installCaches();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('missing', { status: 404 })),
    );
    const { worker } = loadWorker();

    const response = await worker.cacheFirst(new Request(asset));

    expect(response.status).toBe(404);
    expect(fake.urls(SHELL_CACHE)).toEqual([]);
  });
});

describe('networkFirst', () => {
  const page = `${ORIGIN}/PowerTrailBuddy/`;

  // The build's install is the only writer of its cache: a page from the network may be the next build's.
  it('answers from the network and keeps nothing', async () => {
    const fake = installCaches();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('online')),
    );
    const { worker } = loadWorker();

    const response = await worker.networkFirst(new Request(page));

    expect(await response.text()).toBe('online');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fake.urls(SHELL_CACHE)).toEqual([]);
  });

  it('passes a failed response on, still readable, when nothing is kept', async () => {
    installCaches();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('error', { status: 500 })),
    );
    const { worker } = loadWorker();

    const response = await worker.networkFirst(new Request(page));

    expect(response.status).toBe(500);
    expect(await response.text()).toBe('error');
  });

  // An outage or rate limit at the host must not cost the user an app that is on the device.
  it.each([
    [429, 'kept'],
    [500, 'kept'],
    [503, 'kept'],
    [404, 'from the host'],
    [499, 'from the host'],
  ])(
    'answers a page the host returns %i for with the one %s',
    async (status, expected) => {
      const fake = installCaches();
      await (
        await fake.storage.open(SHELL_CACHE)
      ).put(page, new Response('kept'));
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('from the host', { status })),
      );
      const { worker } = loadWorker();

      const response = await worker.networkFirst(new Request(page));

      expect(await response.text()).toBe(expected);
    },
  );

  // What a hotspot's login page looks like to the worker: only the browser can follow the redirect.
  it('passes a redirect it cannot read on', async () => {
    const fake = installCaches();
    await (
      await fake.storage.open(SHELL_CACHE)
    ).put(page, new Response('kept'));
    const redirect = Response.error();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => redirect),
    );
    const { worker } = loadWorker();

    expect(await worker.networkFirst(new Request(page))).toBe(redirect);
  });

  it('opens the last shell it kept when offline', async () => {
    const fake = installCaches();
    await (
      await fake.storage.open(SHELL_CACHE)
    ).put(page, new Response('kept'));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const { worker } = loadWorker();

    const response = await worker.networkFirst(new Request(page));

    expect(await response.text()).toBe('kept');
  });

  it('opens the kept page for a navigation that adds a query, as after a share', async () => {
    const fake = installCaches();
    await (
      await fake.storage.open(SHELL_CACHE)
    ).put(page, new Response('kept'));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    const { worker } = loadWorker();

    const response = await worker.networkFirst(new Request(`${page}?shared=1`));

    expect(await response.text()).toBe('kept');
  });

  it('waits about three seconds for the network before it opens the kept shell', () => {
    const { worker } = loadWorker();
    expect(worker.NETWORK_TIMEOUT_MS).toBe(3000);
  });

  it('opens the kept shell when the network does not answer in time', async () => {
    const fake = installCaches();
    await (
      await fake.storage.open(SHELL_CACHE)
    ).put(page, new Response('kept'));
    hangingFetch();
    const { worker } = loadWorker();

    const response = await worker.networkFirst(new Request(page), 5);

    expect(await response.text()).toBe('kept');
  });

  // After a deploy, on a weak signal: the next build's page arrives late, and its chunks are in no cache.
  it("still opens this build's page offline after the next build's page arrived late", async () => {
    const fake = installCaches();
    await (
      await fake.storage.open(SHELL_CACHE)
    ).put(page, new Response('build b1'));
    const network = hangingFetch();
    const { worker } = loadWorker();

    expect(await (await worker.networkFirst(new Request(page), 5)).text()).toBe(
      'build b1',
    );
    network.answer(new Response('build b2'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    const offline = await worker.networkFirst(new Request(page));

    expect(await offline.text()).toBe('build b1');
    expect(fake.urls(SHELL_CACHE)).toEqual([page]);
  });

  it('answers from the network when it is quicker than the timeout', async () => {
    const fake = installCaches();
    await (
      await fake.storage.open(SHELL_CACHE)
    ).put(page, new Response('kept'));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('online')),
    );
    const { worker } = loadWorker();

    const response = await worker.networkFirst(new Request(page), 60_000);

    expect(await response.text()).toBe('online');
  });

  it('gives up on an answer after the timeout, saying so', async () => {
    const { worker } = loadWorker();

    await expect(
      worker.settlesWithin(new Promise(() => {}), 5),
    ).rejects.toThrow(new Error('No answer within 5 ms'));
  });

  it('leaves no timer behind once the network has answered', async () => {
    vi.useFakeTimers();
    try {
      const { worker } = loadWorker();

      expect(await worker.settlesWithin(Promise.resolve('online'), 3000)).toBe(
        'online',
      );
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps waiting for a slow network when nothing is kept', async () => {
    installCaches();
    const network = hangingFetch();
    const { worker } = loadWorker();

    const answered = worker.networkFirst(new Request(page), 5);
    await new Promise((resolve) => setTimeout(resolve, 20));
    network.answer(new Response('slow'));

    expect(await (await answered).text()).toBe('slow');
  });

  it('fails as the network did when offline with nothing kept', async () => {
    installCaches();
    const offline = new TypeError('offline');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(offline));
    const { worker } = loadWorker();

    await expect(worker.networkFirst(new Request(page))).rejects.toBe(offline);
  });
});
