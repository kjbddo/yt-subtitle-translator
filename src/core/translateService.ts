import { cacheKey, readCache, writeCache, type KeyValueStore } from './cache';
import type { Translator } from './translator';
import type { Block, TranslatedBlock } from './types';

export interface TranslateRequest {
  type: 'TRANSLATE';
  videoId: string;
  trackId: string;
  source: string;
  target: string;
  blocks: Block[];
}

export type TranslateResponse =
  | { ok: true; cached: boolean; blocks: TranslatedBlock[] }
  | { ok: false; error: string };

export interface TranslateDeps {
  store: KeyValueStore;
  translator: Translator;
  now: () => number;
}

/**
 * 번역 요청 하나를 처리한다. 캐시를 먼저 보고, 없으면 번역해 저장한다.
 * 일부라도 실패한 결과는 캐시에 남기지 않는다(다음에 다시 시도할 수 있게).
 */
export async function handleTranslateMessage(
  request: TranslateRequest,
  deps: TranslateDeps,
): Promise<TranslateResponse> {
  const { store, translator, now } = deps;

  if (request.blocks.length === 0) return { ok: true, cached: false, blocks: [] };

  const key = cacheKey(request.videoId, request.trackId, request.target);

  try {
    const cached = await readCache(store, key);
    if (cached !== null && cached.blocks.length === request.blocks.length) {
      return { ok: true, cached: true, blocks: cached.blocks };
    }

    const translations = await translator.translate(
      request.blocks.map((block) => block.text),
      request.source,
      request.target,
    );

    const blocks: TranslatedBlock[] = request.blocks.map((block, index) => ({
      ...block,
      translated: translations[index] ?? null,
    }));

    if (blocks.every((block) => block.translated !== null)) {
      await writeCache(store, key, { blocks, savedAt: now() }, now());
    }

    return { ok: true, cached: false, blocks };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
