/**
 * Vitest setup: zustand's persist middleware reads `window.localStorage` and
 * logs warnings when it is missing. Node-environment tests therefore get a
 * minimal `window` + in-memory Storage shim. The jsdom environment already
 * provides both and is left untouched.
 */
if (typeof (globalThis as { window?: unknown }).window === 'undefined') {
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
  // Point `window` at globalThis so `window.localStorage` resolves to the shim
  // while `typeof document` stays undefined (scanner/cache node paths).
  Object.defineProperty(globalThis, 'window', {
    value: globalThis,
    configurable: true,
    writable: true,
  });
}

export {};
