'use client';

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  addWalkingDistances,
  dropRetiredData,
  loadWalkingDistances,
} from './data/store';
import { fetchWalkingDistances } from './data/walkingRoutes';
import type { Geocache } from './lib/geocache/types';
import { routingBatches } from './lib/routing/planRouting';
import {
  afterFailure,
  belowRequestCap,
  checkOf,
  mayRetry,
  nextRequest,
  nextRequestDelay,
  NO_REQUEST,
  NO_REQUEST_YET,
  type RouteCheck,
} from './lib/routing/requestPolicy';
import { DEFAULT_TRAIL_SETTINGS, type TrailSettings } from './lib/trails/types';
import {
  NO_WALKING_DISTANCES,
  type WalkingDistances,
} from './lib/trails/walkingDistances';
import { useOnline } from './useBrowserState';

export type { RouteCheck } from './lib/routing/requestPolicy';

interface RouteInput {
  caches: readonly Geocache[];
  settings: TrailSettings;
  locallyFound: ReadonlySet<string>;
  /** The time the user has, which cuts the trails whose legs are routed last. */
  maxWalkMinutes: number;
  /** The user opted in to sending trail caches' coordinates to the routing server. */
  enabled: boolean;
  /** Plans and asks for nothing, as while a walk hides the trails or the store is cleared; what is known, or on its way, is still kept. */
  paused: boolean;
}

interface PlanInput extends RouteInput {
  distances: WalkingDistances;
}

// Nothing to plan, so the first paint never waits for the first plan.
const NO_PLAN_INPUT: PlanInput = {
  caches: [],
  settings: DEFAULT_TRAIL_SETTINGS,
  locallyFound: new Set(),
  maxWalkMinutes: Infinity,
  enabled: false,
  paused: false,
  distances: NO_WALKING_DISTANCES,
};

/** Routed walking distances for the trails' caches, planned in a deferred render, fetched one batch a second while enabled and kept in IndexedDB; `clear` forgets them all. */
export function useWalkingDistances({
  caches,
  settings,
  locallyFound,
  maxWalkMinutes,
  enabled,
  paused,
}: RouteInput): {
  walkingDistances: WalkingDistances;
  check: RouteCheck;
  clear: () => void;
} {
  const [distances, setDistances] =
    useState<WalkingDistances>(NO_WALKING_DISTANCES);
  const [loaded, setLoaded] = useState(false);
  // Failed requests in a row; each one puts the next try off for longer.
  const [failures, setFailures] = useState(0);
  // The store is only a cache here: without it the check goes on, and says at its end that nothing was kept.
  const [unsaved, setUnsaved] = useState(false);
  const [requestCount, setRequestCount] = useState(0);
  const [inFlight, setInFlight] = useState(false);
  const [wasEnabled, setWasEnabled] = useState(enabled);
  const [request, setRequest] = useState(NO_REQUEST);
  const online = useOnline();
  const [wasOnline, setWasOnline] = useState(online);
  const times = useRef(NO_REQUEST_YET);
  // An answer merges into the latest distances, which the deferred plan may lag behind.
  const latest = useRef(NO_WALKING_DISTANCES);
  // Aborted by a clear, so stored pairs it overtakes never come back.
  const loading = useRef(new AbortController());
  // Aborts what was sent: turning routes off, leaving the page or a clear, never newer input.
  const sent = useRef(new AbortController());

  const keep = useCallback((next: WalkingDistances) => {
    latest.current = next;
    setDistances(next);
  }, []);

  // Turning it on again, or a connection that is back, is a fresh try after failures.
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    if (enabled) {
      setFailures(0);
      setUnsaved(false);
    }
  }
  if (wasOnline !== online) {
    setWasOnline(online);
    if (online) setFailures(0);
  }

  useEffect(() => {
    const controller = new AbortController();
    loading.current = controller;
    const { signal } = controller;
    loadWalkingDistances().then(
      (stored) => {
        if (signal.aborted) return;
        keep(stored);
        setLoaded(true);
      },
      () => {
        if (signal.aborted) return;
        setUnsaved(true);
        setLoaded(true);
      },
    );
    return () => controller.abort();
  }, [keep]);

  useEffect(() => {
    // Nothing reads it, so a refusal needs no notice: the next start tries again.
    dropRetiredData().catch(() => {});
  }, []);

  // A request already sent is answered even if the input moves on; only turning routes off or leaving drops it.
  useEffect(() => {
    if (!enabled) return;
    sent.current = new AbortController();
    return () => {
      // The one in use by now: a clear has put another in place.
      sent.current.abort();
      setInFlight(false);
    };
  }, [enabled]);

  const input = useMemo(
    () => ({
      caches,
      settings,
      locallyFound,
      maxWalkMinutes,
      enabled,
      paused,
      distances,
    }),
    [
      caches,
      settings,
      locallyFound,
      maxWalkMinutes,
      enabled,
      paused,
      distances,
    ],
  );
  const deferred = useDeferredValue(input, NO_PLAN_INPUT);
  const planning = deferred.enabled && !deferred.paused;
  const batches = useMemo(
    () =>
      planning
        ? routingBatches(deferred.caches, {
            settings: deferred.settings,
            locallyFound: deferred.locallyFound,
            walkingDistances: deferred.distances,
            maxWalkMinutes: deferred.maxWalkMinutes,
          })
        : [],
    [deferred, planning],
  );

  const next = nextRequest({
    // Until the stored distances are in, the batches are an estimate to show, not requests to send.
    mayRequest:
      enabled &&
      !paused &&
      loaded &&
      mayRetry(failures) &&
      !inFlight &&
      belowRequestCap(requestCount),
    planned: deferred === input,
    batches,
    current: request,
  });
  if (next.url !== request.url) setRequest(next);

  useEffect(() => {
    if (request.caches.length === 0) return;
    const timer = setTimeout(
      () => {
        const controller = sent.current;
        const { signal } = controller;
        times.current = {
          ...times.current,
          lastRequestAt: performance.now(),
        };
        setRequestCount((count) => count + 1);
        setInFlight(true);
        fetchWalkingDistances(request.caches, signal)
          .then(
            (entries) => {
              if (signal.aborted) return;
              const merged = new Map(latest.current);
              for (const [pair, meters] of entries) merged.set(pair, meters);
              keep(merged);
              setFailures(0);
              addWalkingDistances(entries).catch(() => setUnsaved(true));
            },
            (error: unknown) => {
              // An abort is routes turned off, the page left or a clear, not a failure.
              if (signal.aborted) return;
              const now = performance.now();
              times.current = afterFailure(times.current, { error, now });
              setFailures((count) => count + 1);
            },
          )
          .finally(() => {
            // A clear has already moved on to a fresh controller and let the next request go.
            if (sent.current === controller) setInFlight(false);
          });
      },
      nextRequestDelay(times.current, { failures, now: performance.now() }),
    );
    // Only a request not yet sent gives way to newer input; one sent is answered.
    return () => clearTimeout(timer);
  }, [request, failures, keep]);

  const clear = useCallback(() => {
    loading.current.abort();
    sent.current.abort();
    sent.current = new AbortController();
    setInFlight(false);
    // The cancelled request is not pending any more: the same batch, planned again, is sent again.
    setRequest(NO_REQUEST);
    keep(NO_WALKING_DISTANCES);
    setUnsaved(false);
    setLoaded(true);
  }, [keep]);

  return {
    walkingDistances: enabled ? distances : NO_WALKING_DISTANCES,
    // Off until a plan with routes on exists, so neither turning them on nor the end of a walk flashes "done".
    check: checkOf({
      enabled: enabled && planning,
      failures,
      unsaved,
      remaining: batches.length,
      requestCount,
    }),
    clear,
  };
}
