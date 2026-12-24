import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Geocache } from '../lib/geocache/types';
import {
  DEFAULT_TRAIL_SETTINGS,
  type TrailSettings,
} from '../lib/trails/types';
import type { WalkState } from '../lib/walk/walk';
import {
  memoryIdb,
  storedKeys,
  storedValue,
  storeValue,
} from './memoryIdb.test-support';
import {
  addWalkingDistances,
  clearAllData,
  DEFAULT_PREFERENCES,
  dropRetiredData,
  loadCaches,
  loadIgnored,
  loadImportInfo,
  loadLocallyFound,
  loadPreferences,
  loadSettings,
  loadWalk,
  loadWalkingDistances,
  markQueryRemoved,
  mergeIntoStoredCaches,
  saveImportInfo,
  saveSettings,
  saveWalk,
  updateIgnored,
  updateLocallyFound,
  updatePreferences,
  updateWalk,
} from './store';

vi.mock('idb-keyval', () => import('./memoryIdb.test-support'));

const CACHE: Geocache = {
  code: 'GC0TEST',
  name: 'Invented bench',
  type: 'traditional',
  difficulty: 1.5,
  terrain: 2,
  container: 'Micro',
  available: true,
  archived: false,
  found: false,
  placedBy: 'Nobody Real',
  hint: 'Under the stone',
  recentLogs: [{ type: 'found', date: '2026-05-01' }],
  sources: ['26071826'],
  parking: { latitude: 47.11, longitude: 8.21 },
  latitude: 47.1,
  longitude: 8.2,
};

const IMPORT = { caches: [CACHE], sources: CACHE.sources };

const WALK: WalkState = {
  trailId: 'GC0TEST-12',
  codes: ['GC0TEST', 'GC0TEST2', 'GC0TEST3'],
  startedAt: '2026-05-01T08:00:00.000Z',
  outcomes: {
    GC0TEST: { outcome: 'found', at: '2026-05-01T08:10:00.000Z' },
    GC0TEST2: { outcome: 'dnf', at: '2026-05-01T08:20:00.000Z' },
    GC0TEST3: { outcome: 'skipped', at: '2026-05-01T08:25:00.000Z' },
  },
  history: ['GC0TEST', 'GC0TEST2', 'GC0TEST3'],
};

beforeEach(() => {
  memoryIdb.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('caches', () => {
  it('reads nothing before anything was imported', async () => {
    expect(await loadCaches()).toEqual([]);
  });

  it('reads back what was imported, in its own store and key', async () => {
    expect(await mergeIntoStoredCaches(IMPORT)).toEqual({
      caches: [CACHE],
      removedCount: 0,
    });

    expect(await loadCaches()).toEqual([CACHE]);
    expect(storedValue('caches')).toEqual([CACHE]);
  });

  it('merges an import into what is stored, and says how many it replaced', async () => {
    const gone = { ...CACHE, code: 'GC0GONE' };
    const other = { ...CACHE, code: 'GC0OTHER', sources: ['other'] };
    storeValue('caches', [gone, other]);

    expect(await mergeIntoStoredCaches(IMPORT)).toEqual({
      caches: [other, CACHE],
      removedCount: 1,
    });
    expect(storedValue('caches')).toEqual([other, CACHE]);
  });

  it('merges into stored caches of an older build as it reads them', async () => {
    const { placedBy, hint, recentLogs, sources, ...older } = CACHE;
    void [placedBy, hint, recentLogs, sources];
    const olderCode = { ...older, code: 'GC0OLD' };
    storeValue('caches', [olderCode, 'junk']);

    const { caches } = await mergeIntoStoredCaches(IMPORT);
    expect(caches).toEqual([
      {
        ...olderCode,
        placedBy: '',
        hint: '',
        recentLogs: [],
        sources: [],
      },
      CACHE,
    ]);
  });

  // Two open windows, each holding the caches it loaded: neither import may overwrite the other.
  it('keeps the imports of two windows made one after the other', async () => {
    const second = { ...CACHE, code: 'GC0SECOND', sources: ['second'] };
    await Promise.all([
      mergeIntoStoredCaches(IMPORT),
      mergeIntoStoredCaches({ caches: [second], sources: ['second'] }),
    ]);

    expect(await loadCaches()).toEqual([CACHE, second]);
  });

  it('reads nothing from a value that is no list', async () => {
    storeValue('caches', { GC0TEST: CACHE });

    expect(await loadCaches()).toEqual([]);
  });

  it('gives a cache stored by an older build an empty owner, hint, log and source list', async () => {
    const laterFields = new Set([
      'placedBy',
      'hint',
      'recentLogs',
      'parking',
      'sources',
    ]);
    const older = Object.fromEntries(
      Object.entries(CACHE).filter(([key]) => !laterFields.has(key)),
    );
    storeValue('caches', [older, 'junk', null]);

    expect(await loadCaches()).toEqual([
      { ...older, placedBy: '', hint: '', recentLogs: [], sources: [] },
    ]);
  });

  it('reads sources in the wrong shape as none', async () => {
    storeValue('caches', [
      { ...CACHE, sources: '26071826' },
      { ...CACHE, code: 'GC0TES2', sources: ['26071826', 7] },
    ]);

    expect(await loadCaches()).toEqual([
      { ...CACHE, sources: [] },
      { ...CACHE, code: 'GC0TES2', sources: [] },
    ]);
  });
});

describe('settings', () => {
  it('reads the defaults before anything was saved', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_TRAIL_SETTINGS);
  });

  it('reads back what was saved', async () => {
    const settings: TrailSettings = {
      ...DEFAULT_TRAIL_SETTINGS,
      cacheTypes: ['traditional', 'multi'],
      maxGapMeters: 500,
    };
    await saveSettings(settings);

    expect(await loadSettings()).toEqual(settings);
    expect(storedValue('settings')).toEqual(settings);
  });

  it('fills in what an older stored shape lacks, and clamps what is out of range', async () => {
    storeValue('settings', { maxGapMeters: 100_000, minCaches: 5 });

    expect(await loadSettings()).toEqual({
      ...DEFAULT_TRAIL_SETTINGS,
      maxGapMeters: 2000,
      minCaches: 5,
    });
  });
});

describe('locally found codes', () => {
  it('reads none before anything was marked', async () => {
    expect(await loadLocallyFound()).toEqual(new Set());
  });

  it('reads back what was marked, stored as a list', async () => {
    await updateLocallyFound((codes) => codes.add('GC0A').add('GC0B'));

    expect(await loadLocallyFound()).toEqual(new Set(['GC0A', 'GC0B']));
    expect(storedValue('locally-found')).toEqual(['GC0A', 'GC0B']);
  });

  // Another open window may have marked caches since this one loaded.
  it('changes the stored codes, keeping what another window marked', async () => {
    storeValue('locally-found', ['GC0OTHER', 'GC0A']);

    await updateLocallyFound((codes) => {
      codes.delete('GC0A');
      return codes.add('GC0B');
    });

    expect(storedValue('locally-found')).toEqual(['GC0OTHER', 'GC0B']);
  });

  it('changes only the codes of a value in an unexpected shape', async () => {
    storeValue('locally-found', ['GC0A', 7]);
    await updateLocallyFound((codes) => codes.add('GC0B'));
    expect(storedValue('locally-found')).toEqual(['GC0A', 'GC0B']);

    storeValue('locally-found', 'GC0A');
    await updateLocallyFound((codes) => codes.add('GC0B'));
    expect(storedValue('locally-found')).toEqual(['GC0B']);
  });

  it('keeps only the codes from a value in an unexpected shape', async () => {
    storeValue('locally-found', ['GC0A', 7, null, 'GC0B']);
    expect(await loadLocallyFound()).toEqual(new Set(['GC0A', 'GC0B']));

    storeValue('locally-found', 'GC0A');
    expect(await loadLocallyFound()).toEqual(new Set());
  });
});

describe('walk', () => {
  it('reads none before a walk started', async () => {
    expect(await loadWalk()).toBeUndefined();
  });

  it('reads back the walk in progress', async () => {
    await saveWalk(WALK);

    expect(await loadWalk()).toEqual(WALK);
    expect(storedValue('walk')).toEqual(WALK);
  });

  it('removes the walk once it ends', async () => {
    await saveWalk(WALK);
    await saveWalk(undefined);

    expect(await loadWalk()).toBeUndefined();
    expect(storedKeys()).not.toContain('walk');
  });

  it('changes the stored walk, and answers what is stored then', async () => {
    storeValue('walk', WALK);
    const seen: (WalkState | undefined)[] = [];
    const turned = { ...WALK, codes: [...WALK.codes].reverse() };

    const answer = await updateWalk((walk) => {
      seen.push(walk);
      return turned;
    });

    expect(seen).toEqual([WALK]);
    expect(answer).toEqual(turned);
    expect(storedValue('walk')).toEqual(turned);
  });

  it('gives a change no walk when none is stored or it cannot be read, and stores none', async () => {
    for (const value of [undefined, { ...WALK, history: 'GC0TEST' }]) {
      storeValue('walk', value);

      const answer = await updateWalk((walk) => walk);

      expect(answer).toBeUndefined();
      expect(storedValue('walk')).toBeUndefined();
    }
  });

  it('reads an empty walk with no outcomes yet', async () => {
    const fresh: WalkState = {
      trailId: 'T',
      codes: [],
      startedAt: '2026-05-01T08:00:00Z',
      outcomes: {},
      history: [],
    };
    storeValue('walk', fresh);

    expect(await loadWalk()).toEqual(fresh);
  });

  it.each([
    ['no object', 'GC0TEST-12'],
    ['a list', [WALK]],
    ['null', null],
    ['no trail id', { ...WALK, trailId: 12 }],
    ['codes that are no list', { ...WALK, codes: 'GC0TEST' }],
    ['a code that is no string', { ...WALK, codes: ['GC0TEST', 2] }],
    ['outcomes that are no object', { ...WALK, outcomes: ['found'] }],
    ['outcomes that are null', { ...WALK, outcomes: null }],
    [
      'an unknown outcome',
      { ...WALK, outcomes: { GC0TEST: { outcome: 'lost', at: 'x' } } },
    ],
    [
      'an outcome of an older build',
      { ...WALK, outcomes: { GC0TEST: 'found' } },
    ],
    [
      'an outcome without a time',
      { ...WALK, outcomes: { GC0TEST: { outcome: 'found' } } },
    ],
    ['no start time', { ...WALK, startedAt: undefined }],
    ['no history', { ...WALK, history: undefined }],
    ['a history that is no list of codes', { ...WALK, history: [1] }],
  ])('drops a stored walk with %s', async (_shape, value) => {
    storeValue('walk', value);

    expect(await loadWalk()).toBeUndefined();
  });
});

describe('clearAllData', () => {
  it('removes everything this app stored, what older builds left included', async () => {
    await mergeIntoStoredCaches(IMPORT);
    await saveSettings(DEFAULT_TRAIL_SETTINGS);
    await updateLocallyFound((codes) => codes.add('GC0A'));
    await saveWalk(WALK);
    await updateIgnored((codes) => codes.add('GC0B'));
    await updatePreferences({
      sort: 'nearest',
      showOtherCaches: false,
      walkingRoutes: true,
    });
    await addWalkingDistances([['a|b', 120]]);
    await saveImportInfo({
      at: '2026-05-01T08:00:00Z',
      cacheCount: 1,
      fileNames: ['a.zip'],
    });
    // From an older build, whose pairs name codes and coordinates too.
    storeValue('walking-distances', new Map([['a|b', 100]]));

    await clearAllData();

    expect(storedKeys()).toEqual([]);
    expect(await loadCaches()).toEqual([]);
    expect(await loadSettings()).toEqual(DEFAULT_TRAIL_SETTINGS);
    expect(await loadLocallyFound()).toEqual(new Set());
    expect(await loadWalk()).toBeUndefined();
    expect(await loadIgnored()).toEqual(new Set());
    expect(await loadPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(await loadImportInfo()).toBeUndefined();
    expect(await loadWalkingDistances()).toEqual(new Map());
  });
});

describe('ignored codes', () => {
  it('reads none before any was ignored, and back what was ignored as a list', async () => {
    expect(await loadIgnored()).toEqual(new Set());
    await updateIgnored((codes) => codes.add('GC0A'));

    expect(await loadIgnored()).toEqual(new Set(['GC0A']));
    expect(storedValue('ignored')).toEqual(['GC0A']);
  });

  it('changes the stored codes, keeping what another window ignored', async () => {
    storeValue('ignored', ['GC0OTHER', 'GC0A', 5]);

    await updateIgnored((codes) => {
      codes.delete('GC0A');
      return codes;
    });

    expect(storedValue('ignored')).toEqual(['GC0OTHER']);
  });

  it('keeps only the codes from a value in an unexpected shape', async () => {
    storeValue('ignored', [3, 'GC0A']);
    expect(await loadIgnored()).toEqual(new Set(['GC0A']));
  });
});

describe('preferences', () => {
  it('reads the defaults before any were saved: best rate first, other caches shown', async () => {
    expect(await loadPreferences()).toEqual({
      sort: 'rate',
      showOtherCaches: true,
      walkingRoutes: false,
    });
  });

  it('reads back what was saved', async () => {
    const saved = {
      sort: 'shortest',
      showOtherCaches: false,
      walkingRoutes: true,
    } as const;
    await updatePreferences(saved);

    expect(await loadPreferences()).toEqual(saved);
    expect(storedValue('preferences')).toEqual(saved);
  });

  it('changes only what it is given, keeping what another window chose', async () => {
    storeValue('preferences', { sort: 'caches', showOtherCaches: 'no' });

    await updatePreferences({ walkingRoutes: true });

    expect(storedValue('preferences')).toEqual({
      sort: 'caches',
      showOtherCaches: true,
      walkingRoutes: true,
    });
  });

  it('defaults each value it cannot read on its own', async () => {
    storeValue('preferences', {
      sort: 'random',
      showOtherCaches: false,
      walkingRoutes: true,
    });
    expect(await loadPreferences()).toEqual({
      sort: 'rate',
      showOtherCaches: false,
      walkingRoutes: true,
    });

    storeValue('preferences', {
      sort: 'caches',
      showOtherCaches: 'no',
      walkingRoutes: 'yes',
    });
    expect(await loadPreferences()).toEqual({
      sort: 'caches',
      showOtherCaches: true,
      walkingRoutes: false,
    });

    storeValue('preferences', ['caches']);
    expect(await loadPreferences()).toEqual(DEFAULT_PREFERENCES);
  });
});

describe('the last import', () => {
  const INFO = {
    at: '2026-05-01T08:00:00Z',
    cacheCount: 812,
    fileNames: ['pq.zip', 'extra.gpx'],
  };

  it('reads none before an import, and back what was saved', async () => {
    expect(await loadImportInfo()).toBeUndefined();
    await saveImportInfo(INFO);

    expect(await loadImportInfo()).toEqual(INFO);
    expect(storedValue('last-import')).toEqual(INFO);
  });

  it('reads a count it cannot read as none', async () => {
    storeValue('last-import', { ...INFO, cacheCount: 'many' });
    expect(await loadImportInfo()).toEqual({ ...INFO, cacheCount: 0 });
  });

  it('keeps when a query was removed since, until the next import', async () => {
    const removedAt = '2026-05-02T08:00:00Z';
    await saveImportInfo(INFO);
    await markQueryRemoved(removedAt);
    expect(await loadImportInfo()).toEqual({ ...INFO, removedAt });

    storeValue('last-import', { ...INFO, removedAt: 5 });
    expect(await loadImportInfo()).toStrictEqual(INFO);
  });

  it('makes no record of a removal alone, as after another window cleared everything', async () => {
    await markQueryRemoved('2026-05-02T08:00:00Z');
    expect(storedValue('last-import')).toBeUndefined();
  });

  it.each([
    ['no object', 'pq.zip'],
    ['no time', { ...INFO, at: 5 }],
    ['file names that are no list of text', { ...INFO, fileNames: 'pq.zip' }],
  ])('drops a record with %s', async (_shape, value) => {
    storeValue('last-import', value);
    expect(await loadImportInfo()).toBeUndefined();
  });
});

describe('when storage refuses a write', () => {
  it.each([
    ['mergeIntoStoredCaches', () => mergeIntoStoredCaches(IMPORT)],
    ['saveSettings', () => saveSettings(DEFAULT_TRAIL_SETTINGS)],
    ['updateLocallyFound', () => updateLocallyFound((codes) => codes)],
    ['saveWalk', () => saveWalk(WALK)],
    ['saveWalk(undefined)', () => saveWalk(undefined)],
    ['updateIgnored', () => updateIgnored((codes) => codes)],
    ['updatePreferences', () => updatePreferences(DEFAULT_PREFERENCES)],
    ['addWalkingDistances', () => addWalkingDistances([])],
    [
      'saveImportInfo',
      () => saveImportInfo({ at: 'x', cacheCount: 0, fileNames: [] }),
    ],
    ['markQueryRemoved', () => markQueryRemoved('x')],
    ['clearAllData', () => clearAllData()],
    ['dropRetiredData', () => dropRetiredData()],
  ])('%s fails rather than pretending it saved', async (_name, write) => {
    memoryIdb.refuseWrites = true;

    await expect(write()).rejects.toThrow('full');
  });
});
