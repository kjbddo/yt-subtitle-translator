const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const DEFAULT_MAX_CHARS = 1500;
const DEFAULT_RETRIES = 2;
const CONCURRENCY = 3;
const BASE_BACKOFF_MS = 200;

export interface FetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<FetchResponse>;

export interface Translator {
  translate(
    texts: string[],
    source: string,
    target: string,
    signal?: AbortSignal,
  ): Promise<(string | null)[]>;
}

export interface TranslatorOptions {
  /** 한 요청에 담을 최대 글자 수. */
  maxChars?: number;
  /** 첫 시도 실패 후 다시 시도할 횟수. */
  retries?: number;
  sleep?: (ms: number) => Promise<void>;
}

export class TranslationAborted extends Error {
  override readonly name = 'TranslationAborted';
  constructor() {
    super('번역이 취소되었습니다');
  }
}

/** 텍스트 목록을 글자 수 상한에 맞춰 요청 단위(인덱스 묶음)로 나눈다. */
export function splitBatches(texts: string[], maxChars: number): number[][] {
  const batches: number[][] = [];
  let current: number[] = [];
  let length = 0;

  texts.forEach((text, index) => {
    const added = current.length === 0 ? text.length : length + 1 + text.length;
    if (current.length > 0 && added > maxChars) {
      batches.push(current);
      current = [];
      length = 0;
    }
    current.push(index);
    length = current.length === 1 ? text.length : length + 1 + text.length;
  });

  if (current.length > 0) batches.push(current);
  return batches;
}

/** 무료 번역 엔드포인트 응답에서 번역문 조각을 이어 붙인다. */
export function parseTranslateResponse(raw: unknown): string {
  if (!Array.isArray(raw)) return '';
  const segments = raw[0];
  if (!Array.isArray(segments)) return '';

  return segments
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
    .join('');
}

function buildUrl(text: string, source: string, target: string): string {
  const params = new URLSearchParams({
    client: 'gtx',
    sl: source,
    tl: target,
    dt: 't',
    q: text,
  });
  return `${ENDPOINT}?${params.toString()}`;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 무료 번역 엔드포인트를 쓰는 번역기.
 * fetch를 주입받아 테스트에서 가짜 응답을 넣을 수 있게 한다.
 */
export function createGoogleTranslator(
  fetchFn: FetchLike,
  options: TranslatorOptions = {},
): Translator {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const sleep = options.sleep ?? defaultSleep;

  const requestOnce = async (
    text: string,
    source: string,
    target: string,
    signal: AbortSignal | undefined,
  ): Promise<string> => {
    throwIfAborted(signal);
    const response = await fetchFn(buildUrl(text, source, target), signal ? { signal } : undefined);
    if (!response.ok) throw new Error(`번역 요청 실패: HTTP ${response.status}`);
    return parseTranslateResponse(await response.json());
  };

  const requestWithRetry = async (
    text: string,
    source: string,
    target: string,
    signal: AbortSignal | undefined,
  ): Promise<string | null> => {
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await requestOnce(text, source, target, signal);
      } catch (error) {
        if (error instanceof TranslationAborted) throw error;
        if (attempt === retries) return null;
        await sleep(BASE_BACKOFF_MS * 2 ** attempt);
      }
    }
    return null;
  };

  const translateBatch = async (
    texts: string[],
    source: string,
    target: string,
    signal: AbortSignal | undefined,
  ): Promise<(string | null)[]> => {
    const joined = await requestWithRetry(texts.join('\n'), source, target, signal);
    if (joined !== null) {
      const lines = joined.replace(/\s+$/, '').split('\n');
      if (lines.length === texts.length) return lines.map((line) => line.trim());
    }

    // 줄이 어긋났거나 배치가 실패했으면 항목별로 다시 시도한다.
    const individual: (string | null)[] = [];
    for (const text of texts) {
      const one = await requestWithRetry(text, source, target, signal);
      individual.push(one === null ? null : one.trim());
    }
    return individual;
  };

  return {
    async translate(texts, source, target, signal) {
      throwIfAborted(signal);
      if (texts.length === 0) return [];

      const batches = splitBatches(texts, maxChars);
      const results: (string | null)[] = new Array(texts.length).fill(null);

      let next = 0;
      const worker = async (): Promise<void> => {
        for (;;) {
          const index = next;
          next += 1;
          const batch = batches[index];
          if (batch === undefined) return;

          const translated = await translateBatch(
            batch.map((i) => texts[i] ?? ''),
            source,
            target,
            signal,
          );
          batch.forEach((textIndex, position) => {
            results[textIndex] = translated[position] ?? null;
          });
        }
      };

      const workers = Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker);
      await Promise.all(workers);
      return results;
    },
  };
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) throw new TranslationAborted();
}
