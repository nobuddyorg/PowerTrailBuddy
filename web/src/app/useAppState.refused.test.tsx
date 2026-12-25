// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { memoryIdb, storedValue } from './data/memoryIdb.test-support';
import { fileOf, gpxOf } from './lib/geocache/gpx.test-support';
import { makeCaches } from './lib/ui-logic/ui.test-support';
import { useAppState } from './useAppState';

vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'));

const GOOD = fileOf(gpxOf(makeCaches(2, 'GCGOOD')), 'good.gpx');
const BROKEN = fileOf('not a zip', 'broken.zip');

async function renderReady() {
  const view = renderHook(() => useAppState());
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  return view;
}

beforeEach(() => memoryIdb.reset());

it('records only the files it read as the last import', async () => {
  const { result } = await renderReady();
  await act(() => result.current.importFiles([BROKEN]));
  expect(result.current.importInfo).toBeUndefined();
  expect(storedValue('last-import')).toBeUndefined();

  await act(() => result.current.importFiles([GOOD, BROKEN]));
  const record = result.current.importInfo;
  expect(record?.fileNames).toEqual(['good.gpx']);

  await act(() => result.current.importFiles([BROKEN]));
  expect(result.current.importInfo).toEqual(record);
  expect(storedValue('last-import')).toEqual(record);
  expect(result.current.lastImport?.files[0].error).toBe('unreadable');
  expect(result.current.caches).toHaveLength(2);
});

it('starts and imports where the browser refuses storage by throwing at once', async () => {
  memoryIdb.throwsOnOpening = true;
  const { result } = await renderReady();
  expect(result.current.error).toBe('load-failed');
  await act(() => result.current.importFiles([GOOD]));
  expect(result.current.caches).toHaveLength(2);
  expect(result.current.error).toBe('save-failed');
});
