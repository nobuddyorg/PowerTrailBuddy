// The one in-memory idb-keyval, for tests of data/ and of the app above it: `vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'))`.

/** Every store's values by key, and switches that make reads or writes fail as a broken or full disk would. */
export const memoryIdb = {
  values: new Map<string, unknown>(),
  refuseReads: false,
  refuseWrites: false,
  /** Opening throws instead of rejecting, as where the user blocked a site's data. */
  throwsOnOpening: false,
  /** The one entry a nearly full disk has no room for, while small ones still fit. */
  refusedName: '',
  /** A clear empties the store at once, as its transaction goes before later ones, but answers only after this. */
  clearAnswersAfter: Promise.resolve(),
  reset() {
    this.values.clear();
    this.refuseReads = false;
    this.refuseWrites = false;
    this.throwsOnOpening = false;
    this.refusedName = '';
    this.clearAnswersAfter = Promise.resolve();
  },
};

const APP_STORE = 'powertrailbuddy/state';

const key = (path: string, name: string) => `${path}:${name}`;

/** idb-keyval's own shape of a store, with the store's path in place of its IDBObjectStore. */
type FakeStore = <T>(
  mode: IDBTransactionMode,
  use: (path: string) => Promise<T>,
) => Promise<T>;

const refused = () =>
  Promise.reject<void>(new DOMException('full', 'QuotaExceededError'));

function write(work: () => void): Promise<void> {
  if (memoryIdb.refuseWrites) return refused();
  work();
  return Promise.resolve();
}

const unreadable = () =>
  Promise.reject<never>(new DOMException('broken', 'UnknownError'));

export function createStore(database: string, store: string): FakeStore {
  return (_mode, use) => {
    if (memoryIdb.throwsOnOpening) {
      throw new DOMException('denied', 'SecurityError');
    }
    return use(`${database}/${store}`);
  };
}

export function get(name: string, store: FakeStore): Promise<unknown> {
  return store('readonly', (path) =>
    memoryIdb.refuseReads
      ? unreadable()
      : Promise.resolve(structuredClone(memoryIdb.values.get(key(path, name)))),
  );
}

export async function getMany(names: string[], store: FakeStore) {
  return Promise.all(names.map((name) => get(name, store)));
}

function namesIn(path: string): string[] {
  const prefix = key(path, '');
  return [...memoryIdb.values.keys()]
    .filter((name) => name.startsWith(prefix))
    .map((name) => name.slice(prefix.length));
}

export function keys(store: FakeStore): Promise<string[]> {
  return store('readonly', (path) =>
    memoryIdb.refuseReads ? unreadable() : Promise.resolve(namesIn(path)),
  );
}

export function set(name: string, value: unknown, store: FakeStore) {
  return store('readwrite', (path) =>
    write(() => memoryIdb.values.set(key(path, name), structuredClone(value))),
  );
}

/** Reads and writes in one step, as idb-keyval does in one transaction. */
export function update(
  name: string,
  updater: (old: unknown) => unknown,
  store: FakeStore,
) {
  return store('readwrite', (path) => {
    if (memoryIdb.refuseReads) return unreadable();
    if (name === memoryIdb.refusedName) return refused();
    return write(() => {
      const old = structuredClone(memoryIdb.values.get(key(path, name)));
      memoryIdb.values.set(key(path, name), structuredClone(updater(old)));
    });
  });
}

export function del(name: string, store: FakeStore) {
  return delMany([name], store);
}

export function delMany(names: string[], store: FakeStore) {
  return store('readwrite', (path) =>
    write(() => {
      for (const name of names) memoryIdb.values.delete(key(path, name));
    }),
  );
}

export function clear(store: FakeStore) {
  return store('readwrite', async (path) => {
    await write(() => {
      for (const name of namesIn(path))
        memoryIdb.values.delete(key(path, name));
    });
    await memoryIdb.clearAnswersAfter;
  });
}

/** What the app stored under `name`, as it would read it back. */
export function storedValue(name: string): unknown {
  return memoryIdb.values.get(key(APP_STORE, name));
}

/** The keys of everything the app stored. */
export function storedKeys(): string[] {
  return namesIn(APP_STORE);
}

/** Puts a value in place, as an earlier session or another window would have left it. */
export function storeValue(name: string, value: unknown): void {
  memoryIdb.values.set(key(APP_STORE, name), value);
}
