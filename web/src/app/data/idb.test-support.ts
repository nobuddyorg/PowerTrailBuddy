// IndexedDB as idb-keyval presents it to data/: databases of key/value stores, values structured-cloned in and out; `vi.mock('idb-keyval', () => import('./idb.test-support'))`.

const APP_STORE = 'powertrailbuddy/state';

/** Every store by name, and switches that make reads or writes fail as a broken or full disk would. */
export const idb = {
  stores: new Map<string, Map<string, unknown>>(),
  refuseReads: false,
  refuseWrites: false,
  reset() {
    this.stores.clear();
    this.refuseReads = false;
    this.refuseWrites = false;
  },
};

function storeOf(store: unknown): Map<string, unknown> {
  const name = String(store);
  const values = idb.stores.get(name) ?? new Map<string, unknown>();
  idb.stores.set(name, values);
  return values;
}

function read<T>(work: () => T): Promise<T> {
  return idb.refuseReads
    ? Promise.reject(new DOMException('broken', 'UnknownError'))
    : Promise.resolve(work());
}

function write(work: () => void): Promise<void> {
  if (idb.refuseWrites) {
    return Promise.reject(new DOMException('full', 'QuotaExceededError'));
  }
  work();
  return Promise.resolve();
}

export const createStore = (database: string, store: string) =>
  `${database}/${store}`;

export const get = (key: string, store: unknown): Promise<unknown> =>
  read(() => structuredClone(storeOf(store).get(key)));

export const getMany = (names: string[], store: unknown): Promise<unknown[]> =>
  read(() => names.map((key) => structuredClone(storeOf(store).get(key))));

export const keys = (store: unknown): Promise<string[]> =>
  read(() => [...storeOf(store).keys()]);

export const set = (key: string, value: unknown, store: unknown) =>
  write(() => storeOf(store).set(key, structuredClone(value)));

export const del = (key: string, store: unknown) =>
  write(() => storeOf(store).delete(key));

export const delMany = (names: string[], store: unknown) =>
  write(() => {
    for (const key of names) storeOf(store).delete(key);
  });

export const clear = (store: unknown) => write(() => storeOf(store).clear());

/** Read and written in one step, as idb-keyval does in one transaction. */
export const update = (
  key: string,
  updater: (old: unknown) => unknown,
  store: unknown,
) =>
  write(() => {
    const old = structuredClone(storeOf(store).get(key));
    storeOf(store).set(key, structuredClone(updater(old)));
  });

/** What the app stored under `key`. */
export function stored(key: string): unknown {
  return storeOf(APP_STORE).get(key);
}

/** The keys of everything the app stored. */
export function storedKeys(): string[] {
  return [...storeOf(APP_STORE).keys()];
}

/** Puts a value in place, as an earlier session or another window would have left it. */
export function storeRaw(key: string, value: unknown): void {
  storeOf(APP_STORE).set(key, value);
}
