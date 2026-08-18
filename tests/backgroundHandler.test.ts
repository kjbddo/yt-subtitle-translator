import { describe, expect, it, vi } from 'vitest';
import { handleTranslateMessage, type TranslateRequest } from '../src/core/translateService';
import type { KeyValueStore } from '../src/core/cache';
import type { Translator } from '../src/core/translator';
import type { Block } from '../src/core/types';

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

const blocks: Block[] = [
  { start: 0, end: 1, text: 'one', cueCount: 1 },
  { start: 1, end: 2, text: 'two', cueCount: 1 },
];

const request: TranslateRequest = {
  type: 'TRANSLATE',
  videoId: 'abc',
  trackId: 'en',
  source: 'en',
  target: 'ko',
  blocks,
};

const upperTranslator = (): Translator => ({
  translate: vi.fn(async (texts: string[]) => texts.map((t) => t.toUpperCase())),
});

describe('handleTranslateMessage', () => {
  it('캐시에 없으면 번역해서 돌려주고 저장한다', async () => {
    const { store, data } = memoryStore();
    const translator = upperTranslator();

    const result = await handleTranslateMessage(request, { store, translator, now: () => 5 });

    expect(result).toEqual({
      ok: true,
      cached: false,
      blocks: [
        { start: 0, end: 1, text: 'one', cueCount: 1, translated: 'ONE' },
        { start: 1, end: 2, text: 'two', cueCount: 1, translated: 'TWO' },
      ],
    });
    expect(data['yst:v1:abc:en:ko']).toBeDefined();
  });

  it('캐시에 있으면 번역기를 부르지 않는다', async () => {
    const cached = blocks.map((b) => ({ ...b, translated: '캐시' }));
    const { store } = memoryStore({ 'yst:v1:abc:en:ko': { blocks: cached, savedAt: 1 } });
    const translator = upperTranslator();

    const result = await handleTranslateMessage(request, { store, translator, now: () => 5 });

    expect(result).toEqual({ ok: true, cached: true, blocks: cached });
    expect(translator.translate).not.toHaveBeenCalled();
  });

  it('일부만 실패하면 실패한 블록은 null로 두고 캐시에 저장하지 않는다', async () => {
    const { store, data } = memoryStore();
    const translator: Translator = { translate: async () => ['ONE', null] };

    const result = await handleTranslateMessage(request, { store, translator, now: () => 5 });

    expect(result.ok).toBe(true);
    expect(result.ok && result.blocks[1]?.translated).toBeNull();
    expect(data['yst:v1:abc:en:ko']).toBeUndefined();
  });

  it('번역기가 던지면 오류 응답을 준다', async () => {
    const { store } = memoryStore();
    const translator: Translator = {
      translate: async () => {
        throw new Error('네트워크 실패');
      },
    };

    const result = await handleTranslateMessage(request, { store, translator, now: () => 5 });

    expect(result).toEqual({ ok: false, error: '네트워크 실패' });
  });

  it('블록이 없으면 번역기를 부르지 않고 빈 결과를 준다', async () => {
    const { store } = memoryStore();
    const translator = upperTranslator();

    const result = await handleTranslateMessage(
      { ...request, blocks: [] },
      { store, translator, now: () => 5 },
    );

    expect(result).toEqual({ ok: true, cached: false, blocks: [] });
    expect(translator.translate).not.toHaveBeenCalled();
  });

  it('번역 결과 개수가 어긋나면 모자란 자리는 null로 채운다', async () => {
    const { store } = memoryStore();
    const translator: Translator = { translate: async () => ['하나'] };

    const result = await handleTranslateMessage(request, { store, translator, now: () => 5 });

    expect(result.ok && result.blocks.map((b) => b.translated)).toEqual(['하나', null]);
  });
});
