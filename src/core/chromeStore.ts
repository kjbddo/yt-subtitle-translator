import type { KeyValueStore } from './cache';

/** chrome.storage 영역을 KeyValueStore로 감싼다. */
export function chromeStore(area: chrome.storage.StorageArea): KeyValueStore {
  return {
    async get(keys) {
      return (await area.get(keys)) as Record<string, unknown>;
    },
    async set(items) {
      await area.set(items);
    },
    async remove(keys) {
      await area.remove(keys);
    },
    async keys() {
      return Object.keys(await area.get(null));
    },
  };
}
