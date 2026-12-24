import { afterEach, describe, expect, it, vi } from 'vitest';

import { tableUrl } from '../lib/routing/osrmTable';
import { RoutingError } from '../lib/routing/requestPolicy';
import { makeCache } from '../lib/trails/trails.test-support';
import { pairKey } from '../lib/trails/walkingDistances';
import { fetchWalkingDistances, REQUEST_TIMEOUT_MS } from './walkingRoutes';

const a = makeCache({ code: 'GCWA', latitude: 48, longitude: 11 });
const b = makeCache({ code: 'GCWB', latitude: 48.001, longitude: 11 });

const TABLE = {
  code: 'Ok',
  distances: [
    [0, 150],
    [150, 0],
  ],
  sources: [{ distance: 4 }, { distance: 6 }],
};

const answeringFetch = () =>
  vi.fn<typeof globalThis.fetch>(() => Promise.resolve(Response.json(TABLE)));

/** A server that never answers, as a stalled connection; gives up only when told to. */
function stalledFetch() {
  return vi.fn(
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('fetchWalkingDistances', () => {
  it('asks the routing server for the table and reads the distances', async () => {
    const fetch = answeringFetch();
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;

    expect(await fetchWalkingDistances([a, b], signal)).toEqual([
      [pairKey(a, b), 160],
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(tableUrl([a, b]));
  });

  it('fails on an error status, naming it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(Response.json({ code: 'TooBig' }, { status: 400 })),
      ),
    );
    await expect(
      fetchWalkingDistances([a, b], new AbortController().signal),
    ).rejects.toThrow(new RoutingError(400, 0));
  });

  it('fails on an answer that is no distance table', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ code: 'NoTable' }))),
    );
    await expect(
      fetchWalkingDistances([a, b], new AbortController().signal),
    ).rejects.toThrow(new Error('Routing failed: NoTable'));
  });

  it('passes on how long the server asks to wait', async () => {
    const refused = () =>
      Promise.resolve(
        new Response('', { status: 429, headers: { 'Retry-After': '30' } }),
      );
    vi.stubGlobal('fetch', vi.fn(refused));
    await expect(
      fetchWalkingDistances([a, b], new AbortController().signal),
    ).rejects.toMatchObject({ name: 'RoutingError', retryAfter: 30_000 });
  });

  it('gives up on a connection that stalls', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', stalledFetch());
    const signal = new AbortController().signal;
    const settled = vi.fn();
    fetchWalkingDistances([a, b], signal).catch(settled);

    expect(REQUEST_TIMEOUT_MS).toBe(20_000);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(false);
  });

  it('gives up on an answer whose body stalls', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, { signal }: { signal: AbortSignal }) => {
        const body = new ReadableStream({
          start: (controller) =>
            signal.addEventListener('abort', () =>
              controller.error(new DOMException('aborted', 'AbortError')),
            ),
        });
        return Promise.resolve(new Response(body));
      }),
    );
    const settled = vi.fn();
    fetchWalkingDistances([a, b], new AbortController().signal).catch(settled);

    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(settled).toHaveBeenCalledTimes(1);
  });

  it('stops when the caller does, and asks nothing for one that already has', async () => {
    const fetch = stalledFetch();
    vi.stubGlobal('fetch', fetch);
    const caller = new AbortController();
    const asked = fetchWalkingDistances([a, b], caller.signal);
    caller.abort();
    await expect(asked).rejects.toThrow('aborted');

    await expect(fetchWalkingDistances([a, b], caller.signal)).rejects.toThrow(
      'aborted',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('leaves no timer and no listener behind once answered', async () => {
    vi.useFakeTimers();
    const fetch = answeringFetch();
    vi.stubGlobal('fetch', fetch);
    const caller = new AbortController();
    await fetchWalkingDistances([a, b], caller.signal);

    expect(vi.getTimerCount()).toBe(0);
    caller.abort();
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);
  });
});
