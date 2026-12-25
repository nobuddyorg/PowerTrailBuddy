// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import {
  memoryIdb,
  storedValue,
  storeValue,
} from './data/memoryIdb.test-support';
import { makeCaches, makeTrail } from './lib/ui-logic/ui.test-support';
import { useAppState } from './useAppState';

vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'));

const PARKING = { latitude: 47.499, longitude: 9.5 };
const CACHES = makeCaches(4, 'GCACT').map((cache, index) =>
  index === 1 ? { ...cache, parking: PARKING } : cache,
);
const TRAIL = makeTrail({ id: 'actions', caches: CACHES });

/** The app's state with the trail's caches imported, as an earlier session left them. */
async function renderImported(caches = CACHES) {
  storeValue('caches', caches);
  const view = renderHook(() => useAppState());
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  return view;
}

beforeEach(() => memoryIdb.reset());

it('keeps where the first outcome was recorded, with the parking nearest to it', async () => {
  const { result } = await renderImported();
  act(() => result.current.startWalk(TRAIL));
  expect(result.current.walk?.start).toBeUndefined();
  act(() => result.current.recordOutcome('GCACT1', 'skipped'));
  act(() => result.current.recordOutcome('GCACT2', 'found'));
  act(() => void result.current.headForCache('GCACT1'));
  expect(result.current.walk?.codes[0]).toBe('GCACT2');
  expect(result.current.walk?.start).toEqual({
    ...CACHES[0],
    parking: PARKING,
  });
  await waitFor(() => expect(storedValue('walk')).toEqual(result.current.walk));
});

it('begins at the first cache still imported', async () => {
  const { result } = await renderImported(CACHES.slice(1));
  act(() => result.current.startWalk(TRAIL));
  act(() => result.current.recordOutcome('GCACT2', 'found'));
  expect(result.current.walk?.start?.code).toBe('GCACT2');
});

it('leaves out of a new walk what was marked while the trail was still shown with it', async () => {
  const { result } = await renderImported();
  act(() => {
    result.current.markFound('GCACT1');
    result.current.ignore('GCACT3');
    result.current.startWalk(TRAIL);
  });
  expect(result.current.walk?.codes).toEqual(['GCACT2', 'GCACT4']);
});
