import type { TranslatedBlock } from './types';

const PREFIX = 'yst:v1:';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 100;

export interface CacheEntry {
  blocks: TranslatedBlock[];
  savedAt: number;
}

/** chrome.storage.local 같은 키-값 저장소의 최소 인터페이스. */
export interface KeyValueStore {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
  keys(): Promise<string[]>;
}

export function cacheKey(videoId: string, trackId: string, target: string): string {
  return `${PREFIX}${videoId}:${trackId}:${target}`;
}

export async function readCache(store: KeyValueStore, key: string): Promise<CacheEntry | null> {
  const found = await store.get([key]);
  return toEntry(found[key]);
}

/** 항목을 저장하고, 오래되었거나 넘치는 캐시를 정리한다. */
export async function writeCache(
  store: KeyValueStore,
  key: string,
  entry: CacheEntry,
  now: number,
): Promise<void> {
  await store.set({ [key]: entry });
  await prune(store, now);
}

/** 확장이 만든 캐시만 전부 지운다. */
export async function clearCache(store: KeyValueStore): Promise<void> {
  const ours = (await store.keys()).filter((key) => key.startsWith(PREFIX));
  if (ours.length > 0) await store.remove(ours);
}

async function prune(store: KeyValueStore, now: number): Promise<void> {
  const ours = (await store.keys()).filter((key) => key.startsWith(PREFIX));
  if (ours.length === 0) return;

  const values = await store.get(ours);
  const alive: { key: string; savedAt: number }[] = [];
  const doomed: string[] = [];

  for (const key of ours) {
    const entry = toEntry(values[key]);
    if (entry === null || now - entry.savedAt > MAX_AGE_MS) doomed.push(key);
    else alive.push({ key, savedAt: entry.savedAt });
  }

  if (alive.length > MAX_ENTRIES) {
    alive.sort((a, b) => b.savedAt - a.savedAt);
    for (const extra of alive.slice(MAX_ENTRIES)) doomed.push(extra.key);
  }

  if (doomed.length > 0) await store.remove(doomed);
}

function toEntry(value: unknown): CacheEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record['blocks']) || typeof record['savedAt'] !== 'number') return null;
  return { blocks: record['blocks'] as TranslatedBlock[], savedAt: record['savedAt'] };
}
