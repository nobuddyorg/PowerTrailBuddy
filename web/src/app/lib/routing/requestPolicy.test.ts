import { describe, expect, it } from 'vitest';

import { makeCache } from '../trails/trails.test-support';
import { tableUrl } from './osrmTable';
import {
  afterFailure,
  belowRequestCap,
  checkOf,
  MAX_FAILURES,
  MAX_REQUESTS,
  mayRetry,
  nextRequest,
  nextRequestDelay,
  NO_REQUEST_YET,
  REQUEST_INTERVAL_MS,
  retryAfterMs,
  RoutingError,
} from './requestPolicy';

const first = [
  makeCache({ code: 'GCQA', latitude: 48, longitude: 11 }),
  makeCache({ code: 'GCQB', latitude: 48.001, longitude: 11 }),
];
const second = [
  makeCache({ code: 'GCQC', latitude: 49, longitude: 11 }),
  makeCache({ code: 'GCQD', latitude: 49.001, longitude: 11 }),
];
const inFlight = { url: tableUrl(second), caches: second };
// No URL to fetch and no caches to send.
const nothing = { url: '', caches: [] };

describe('nextRequest', () => {
  const planned = {
    mayRequest: true,
    planned: true,
    batches: [first, second],
    current: inFlight,
  };

  it("asks for the plan's first batch, named by its URL", () => {
    expect(nextRequest(planned)).toEqual({
      url: tableUrl(first),
      caches: first,
    });
  });

  it('asks for nothing once the plan is empty', () => {
    expect(nextRequest({ ...planned, batches: [] })).toEqual(nothing);
  });

  it('keeps the current request while the plan is behind its input', () => {
    expect(nextRequest({ ...planned, planned: false })).toBe(inFlight);
    expect(nextRequest({ ...planned, planned: false, batches: [] })).toBe(
      inFlight,
    );
  });

  it('asks for nothing once requests must stop, planned or not', () => {
    expect(nextRequest({ ...planned, mayRequest: false })).toEqual(nothing);
    expect(
      nextRequest({ ...planned, mayRequest: false, planned: false }),
    ).toEqual(nothing);
  });
});

const checking = {
  enabled: true,
  failures: 0,
  unsaved: false,
  remaining: 3,
  requestCount: 0,
};

describe('belowRequestCap', () => {
  it(`allows ${MAX_REQUESTS} requests a visit and no more`, () => {
    expect(MAX_REQUESTS).toBe(60);
    expect(belowRequestCap(0)).toBe(true);
    expect(belowRequestCap(MAX_REQUESTS - 1)).toBe(true);
    expect(belowRequestCap(MAX_REQUESTS)).toBe(false);
    expect(belowRequestCap(MAX_REQUESTS + 1)).toBe(false);
  });
});

describe('mayRetry', () => {
  it('gives up after four failures in a row', () => {
    expect(MAX_FAILURES).toBe(4);
    expect(mayRetry(0)).toBe(true);
    expect(mayRetry(3)).toBe(true);
    expect(mayRetry(4)).toBe(false);
    expect(mayRetry(5)).toBe(false);
  });
});

describe('nextRequestDelay', () => {
  const sent = { ...NO_REQUEST_YET, lastRequestAt: 5000 };
  const delay = (times: typeof sent, failures: number, now: number) =>
    nextRequestDelay(times, { failures, now });

  it('waits a full second after a request that has just gone', () => {
    expect(REQUEST_INTERVAL_MS).toBe(1000);
    expect(delay(sent, 0, 5000)).toBe(1000);
  });

  it('waits only what is left of the second', () => {
    expect(delay(sent, 0, 5300)).toBe(700);
    expect(delay(sent, 0, 5999)).toBe(1);
  });

  it('waits not at all once the second is over, or before any request', () => {
    expect(delay(sent, 0, 6000)).toBe(0);
    expect(delay(sent, 0, 9000)).toBe(0);
    expect(delay(NO_REQUEST_YET, 0, 0)).toBe(0);
  });

  it('waits 5, 20 and then 80 seconds from the failure, however long the request took', () => {
    const failed = { ...sent, lastFailureAt: 25_000 };
    expect(delay(failed, 1, 25_000)).toBe(5000);
    expect(delay(failed, 2, 25_000)).toBe(20_000);
    expect(delay(failed, 3, 25_000)).toBe(80_000);
    expect(delay(failed, 1, 29_000)).toBe(1000);
  });

  it('drops the wait for a fresh try, but never the second between requests', () => {
    const failed = { ...sent, lastFailureAt: 5200 };
    expect(delay(failed, 0, 5200)).toBe(800);
    expect(delay(failed, 0, 6500)).toBe(0);
  });

  it('keeps the wait the server asked for, for a fresh try too', () => {
    const refused = { ...sent, lastFailureAt: 5200, notBefore: 65_200 };
    expect(delay(refused, 1, 5200)).toBe(60_000);
    expect(delay(refused, 0, 5200)).toBe(60_000);
    expect(delay(refused, 3, 5200)).toBe(80_000);
  });
});

describe('retryAfterMs', () => {
  const NOW = Date.parse('2026-05-01T08:00:00Z');

  it('reads seconds, or a date', () => {
    expect(retryAfterMs('120', NOW)).toBe(120_000);
    expect(retryAfterMs('Fri, 01 May 2026 08:00:30 GMT', NOW)).toBe(30_000);
  });

  it('is no wait without a header, with one it cannot read or with a time past', () => {
    expect(retryAfterMs(null, NOW)).toBe(0);
    expect(retryAfterMs('', NOW)).toBe(0);
    expect(retryAfterMs('soon', NOW)).toBe(0);
    expect(retryAfterMs('-5', NOW)).toBe(0);
    expect(retryAfterMs('Fri, 01 May 2026 07:00:00 GMT', NOW)).toBe(0);
  });

  it('is a day at most', () => {
    expect(retryAfterMs('86399', NOW)).toBe(86_399_000);
    expect(retryAfterMs('9999999', NOW)).toBe(86_400_000);
  });
});

describe('afterFailure', () => {
  const times = { ...NO_REQUEST_YET, lastRequestAt: 100 };

  it('notes when it failed, and until when the server asked to wait', () => {
    const error = new RoutingError(429, 60_000);
    expect(afterFailure(times, { error, now: 300 })).toEqual({
      lastRequestAt: 100,
      lastFailureAt: 300,
      notBefore: 60_300,
    });
  });

  it('asks for no wait of its own where the server never answered', () => {
    const error = new TypeError('Failed to fetch');
    expect(afterFailure(times, { error, now: 300 })).toEqual({
      lastRequestAt: 100,
      lastFailureAt: 300,
      notBefore: 300,
    });
  });
});

describe('RoutingError', () => {
  it('names itself and the status', () => {
    const error = new RoutingError(503, 0);
    expect(error.name).toBe('RoutingError');
    expect(error.message).toBe('Routing server: 503');
  });
});

describe('checkOf', () => {
  it('says how many requests are left while checking', () => {
    expect(checkOf(checking)).toEqual({ status: 'checking', remaining: 3 });
    expect(checkOf({ ...checking, requestCount: MAX_REQUESTS - 3 })).toEqual({
      status: 'checking',
      remaining: 3,
    });
  });

  it('promises no more requests than the visit may still send', () => {
    expect(checkOf({ ...checking, requestCount: MAX_REQUESTS - 1 })).toEqual({
      status: 'checking',
      remaining: 1,
    });
  });

  it('is off while disabled, whatever else holds', () => {
    expect(
      checkOf({
        enabled: false,
        failures: 1,
        unsaved: true,
        remaining: 0,
        requestCount: MAX_REQUESTS,
      }),
    ).toEqual({ status: 'off' });
  });

  it('puts a failure before being limited, as long as anything is left to ask', () => {
    const failed = { ...checking, failures: 1, requestCount: MAX_REQUESTS };
    expect(checkOf(failed)).toEqual({ status: 'failed' });
    expect(checkOf({ ...failed, remaining: 0 })).toEqual({ status: 'done' });
  });

  it('is done with nothing left, even at the cap', () => {
    expect(
      checkOf({ ...checking, remaining: 0, requestCount: MAX_REQUESTS }),
    ).toEqual({ status: 'done' });
  });

  it('says that nothing was kept only once nothing is left to ask', () => {
    const unsaved = { ...checking, unsaved: true };
    expect(checkOf(unsaved)).toEqual({ status: 'checking', remaining: 3 });
    expect(checkOf({ ...unsaved, remaining: 0 })).toEqual({
      status: 'unsaved',
    });
    expect(checkOf({ ...unsaved, requestCount: MAX_REQUESTS })).toEqual({
      status: 'limited',
    });
  });

  it('is limited at the cap with requests left', () => {
    expect(checkOf({ ...checking, requestCount: MAX_REQUESTS })).toEqual({
      status: 'limited',
    });
  });
});
