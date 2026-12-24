// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readStoredValue,
  requestPersistentStorage,
  writeStoredValue,
} from './browserStorage';
import { refuseStorage } from './browserStorage.test-support';

function refuseStorageAccess() {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
}

describe('browser storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('when storage works', () => {
    it('reads back what was written under the same key', () => {
      writeStoredValue('key', 'value');

      expect(window.localStorage.getItem('key')).toBe('value');
      expect(readStoredValue('key')).toBe('value');
    });

    it('reads nothing for a key never written', () => {
      expect(readStoredValue('key')).toBeNull();
    });
  });

  describe('when a storage call throws', () => {
    it('reads nothing', () => {
      window.localStorage.setItem('key', 'value');
      refuseStorage('getItem');

      expect(readStoredValue('key')).toBeNull();
    });

    it('writes nothing, without an error', () => {
      refuseStorage('setItem');

      expect(() => writeStoredValue('key', 'value')).not.toThrow();
    });
  });

  describe('when reaching storage at all throws', () => {
    it('reads nothing', () => {
      window.localStorage.setItem('key', 'value');
      refuseStorageAccess();

      expect(readStoredValue('key')).toBeNull();
    });

    it('writes nothing, without an error', () => {
      refuseStorageAccess();

      expect(() => writeStoredValue('key', 'value')).not.toThrow();
    });
  });

  describe('asking to keep the data', () => {
    function stubPersist(persist: () => Promise<boolean>) {
      vi.stubGlobal('navigator', { storage: { persist } });
    }

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('asks the browser to keep it', async () => {
      const persist = vi.fn(() => Promise.resolve(true));
      stubPersist(persist);

      await requestPersistentStorage();

      expect(persist).toHaveBeenCalledOnce();
    });

    it('takes a refusal, an error or a browser without the API without an error', async () => {
      stubPersist(() => Promise.resolve(false));
      await expect(requestPersistentStorage()).resolves.toBeUndefined();
      stubPersist(() => Promise.reject(new TypeError('blocked')));
      await expect(requestPersistentStorage()).resolves.toBeUndefined();
      vi.stubGlobal('navigator', {});
      await expect(requestPersistentStorage()).resolves.toBeUndefined();
    });
  });
});
