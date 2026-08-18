import { describe, expect, it } from 'vitest';
import { cacheKey, clearCache, readCache, writeCache, type KeyValueStore } from '../src/core/cache';
import type { TranslatedBlock } from '../src/core/types';

const memoryStore = (initial: Record<string, unknown> = {}) => {
  const data: Record<string, unknown> = { ...initial };
  const store: KeyValueStore = {
    async get(keys) {
      const out: Record<string, unknown> = {};
      for (const key of keys) if (key in data) out[key] = data[key];
      return out;
    },
    async set(items) {
      Object.assign(data, items);
    },
    async remove(keys) {
      for (const key of keys) delete data[key];
    },
    async keys() {
      return Object.keys(data);
    },
  };
  return { store, data };
};

const blocks: TranslatedBlock[] = [
  { start: 0, end: 1, text: 'hi', cueCount: 1, translated: '안녕' },
];

const DAY = 24 * 60 * 60 * 1000;

describe('cacheKey', () => {
  it('영상·트랙·대상 언어를 묶어 키를 만든다', () => {
    expect(cacheKey('abc123', 'en.asr', 'ko')).toBe('yst:v1:abc123:en.asr:ko');
  });
});

describe('readCache', () => {
  it('없는 키는 null', async () => {
    const { store } = memoryStore();
    expect(await readCache(store, 'yst:v1:x:en:ko')).toBeNull();
  });

  it('저장한 항목을 그대로 읽는다', async () => {
    const { store } = memoryStore();
    await writeCache(store, 'yst:v1:x:en:ko', { blocks, savedAt: 1000 }, 1000);
    expect(await readCache(store, 'yst:v1:x:en:ko')).toEqual({ blocks, savedAt: 1000 });
  });

  it('저장된 값이 깨져 있으면 null', async () => {
    const { store } = memoryStore({ 'yst:v1:x:en:ko': { nope: true } });
    expect(await readCache(store, 'yst:v1:x:en:ko')).toBeNull();
  });
});

describe('writeCache', () => {
  it('30일이 지난 항목을 정리한다', async () => {
    const now = 100 * DAY;
    const { store, data } = memoryStore({
      'yst:v1:old:en:ko': { blocks, savedAt: now - 31 * DAY },
      'yst:v1:fresh:en:ko': { blocks, savedAt: now - 2 * DAY },
    });

    await writeCache(store, 'yst:v1:new:en:ko', { blocks, savedAt: now }, now);

    expect(Object.keys(data).sort()).toEqual(['yst:v1:fresh:en:ko', 'yst:v1:new:en:ko']);
  });

  it('항목이 100개를 넘으면 오래된 것부터 지운다', async () => {
    const now = 1000 * DAY;
    const initial: Record<string, unknown> = {};
    for (let i = 0; i < 120; i += 1) {
      initial[`yst:v1:v${i}:en:ko`] = { blocks, savedAt: now - i * 1000 };
    }
    const { store, data } = memoryStore(initial);

    await writeCache(store, 'yst:v1:newest:en:ko', { blocks, savedAt: now }, now);

    const remaining = Object.keys(data);
    expect(remaining).toHaveLength(100);
    expect(remaining).toContain('yst:v1:newest:en:ko');
    expect(remaining).not.toContain('yst:v1:v119:en:ko');
  });

  it('확장이 쓰지 않는 키는 건드리지 않는다', async () => {
    const now = 100 * DAY;
    const { store, data } = memoryStore({ prefs: { targetLang: 'ko' }, 'other:v1': 1 });

    await writeCache(store, 'yst:v1:x:en:ko', { blocks, savedAt: now }, now);

    expect(data['prefs']).toEqual({ targetLang: 'ko' });
    expect(data['other:v1']).toBe(1);
  });
});

describe('clearCache', () => {
  it('확장 캐시 키만 지운다', async () => {
    const { store, data } = memoryStore({
      'yst:v1:a:en:ko': { blocks, savedAt: 1 },
      prefs: { targetLang: 'ko' },
    });

    await clearCache(store);

    expect(Object.keys(data)).toEqual(['prefs']);
  });
});
