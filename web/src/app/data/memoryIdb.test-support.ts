// The one in-memory idb-keyval, for tests of data/ and of the app above it: `vi.mock('idb-keyval', () => import('./data/memoryIdb.test-support'))`.

/** Every store's values by key, and switches that make reads or writes fail as a broken or full disk would. */
export const memoryIdb = {
  values: new Map<string, unknown>(),
  refuseReads: false,
  refuseWrites: false,
  /** The one entry a nearly full disk has no room for, while small ones still fit. */
  refusedName: '',
  /** A clear empties the store at once, as its transaction goes before later ones, but answers only after this. */
  clearAnswersAfter: Promise.resolve(),
  reset() {
    this.values.clear();
    this.refuseReads = false;
    this.refuseWrites = false;
    this.refusedName = '';
    this.clearAnswersAfter = Promise.resolve();
  },
};

const APP_STORE = 'powertrailbuddy/state';

const key = (store: unknown, name: string) => `${String(store)}:${name}`;

const refused = () =>
  Promise.reject<void>(new DOMException('full', 'QuotaExceededError'));

function write(work: () => void): Promise<void> {
  if (memoryIdb.refuseWrites) return refused();
  work();
  return Promise.resolve();
}

export function createStore(database: string, store: string): string {
  return `${database}/${store}`;
}

export function get(name: string, store: unknown): Promise<unknown> {
  if (memoryIdb.refuseReads) {
    return Promise.reject(new DOMException('broken', 'UnknownError'));
  }
  return Promise.resolve(
    structuredClone(memoryIdb.values.get(key(store, name))),
  );
}

export async function getMany(names: string[], store: unknown) {
  return Promise.all(names.map((name) => get(name, store)));
}

function namesIn(store: unknown): string[] {
  const prefix = key(store, '');
  return [...memoryIdb.values.keys()]
    .filter((name) => name.startsWith(prefix))
    .map((name) => name.slice(prefix.length));
}

export function keys(store: unknown): Promise<string[]> {
  return memoryIdb.refuseReads
    ? Promise.reject(new DOMException('broken', 'UnknownError'))
    : Promise.resolve(namesIn(store));
}

export function set(name: string, value: unknown, store: unknown) {
  return write(() =>
    memoryIdb.values.set(key(store, name), structuredClone(value)),
  );
}

/** Reads and writes in one step, as idb-keyval does in one transaction. */
export function update(
  name: string,
  updater: (old: unknown) => unknown,
  store: unknown,
) {
  if (memoryIdb.refuseReads) {
    return Promise.reject(new DOMException('broken', 'UnknownError'));
  }
  if (name === memoryIdb.refusedName) return refused();
  return write(() => {
    const old = structuredClone(memoryIdb.values.get(key(store, name)));
    memoryIdb.values.set(key(store, name), structuredClone(updater(old)));
  });
}

export function del(name: string, store: unknown) {
  return write(() => memoryIdb.values.delete(key(store, name)));
}

export function delMany(names: string[], store: unknown) {
  return write(() => {
    for (const name of names) memoryIdb.values.delete(key(store, name));
  });
}

export async function clear(store: unknown) {
  await delMany(namesIn(store), store);
  await memoryIdb.clearAnswersAfter;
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
