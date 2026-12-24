// An in-memory idb-keyval for tests of the app above data/: `vi.mock('idb-keyval', () => import('./memoryIdb.test-support'))`.

/** Every store's values by key, and switches that make reads or writes fail as a broken or full disk would. */
export const memoryIdb = {
  values: new Map<string, unknown>(),
  refuseReads: false,
  refuseWrites: false,
  /** A clear empties the store at once, as its transaction goes before later ones, but answers only after this. */
  clearAnswersAfter: Promise.resolve(),
  reset() {
    this.values.clear();
    this.refuseReads = false;
    this.refuseWrites = false;
    this.clearAnswersAfter = Promise.resolve();
  },
};

const key = (store: unknown, name: string) => `${String(store)}:${name}`;

function write(work: () => void): Promise<void> {
  if (memoryIdb.refuseWrites) {
    return Promise.reject(new DOMException('full', 'QuotaExceededError'));
  }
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

export function keys(store: unknown): Promise<string[]> {
  if (memoryIdb.refuseReads) {
    return Promise.reject(new DOMException('broken', 'UnknownError'));
  }
  const prefix = key(store, '');
  return Promise.resolve(
    [...memoryIdb.values.keys()]
      .filter((name) => name.startsWith(prefix))
      .map((name) => name.slice(prefix.length)),
  );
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
  await write(() => {
    for (const name of [...memoryIdb.values.keys()]) {
      if (name.startsWith(key(store, ''))) memoryIdb.values.delete(name);
    }
  });
  await memoryIdb.clearAnswersAfter;
}

/** What the app stored under `name`, as it would read it back. */
export function storedValue(name: string): unknown {
  return memoryIdb.values.get(key('powertrailbuddy/state', name));
}

/** Puts a value in place before the app loads, as an earlier session would have left it. */
export function storeValue(name: string, value: unknown): void {
  memoryIdb.values.set(key('powertrailbuddy/state', name), value);
}
