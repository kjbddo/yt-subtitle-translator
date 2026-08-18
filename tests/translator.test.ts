import { describe, expect, it, vi } from 'vitest';
import {
  createGoogleTranslator,
  parseTranslateResponse,
  splitBatches,
  type FetchLike,
} from '../src/core/translator';

const readQuery = (url: string): string => new URL(url).searchParams.get('q') ?? '';

/** 각 줄을 대문자로 바꿔 돌려주는 가짜 번역 응답. */
const fakeBody = (q: string): unknown => [
  q.split('\n').map((line) => [`${line.toUpperCase()}\n`, line, null, null, 3]),
  null,
  'en',
];

const okResponse = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

const fakeFetch = (): FetchLike & { calls: string[] } => {
  const calls: string[] = [];
  const fn = (async (url: string) => {
    calls.push(url);
    return okResponse(fakeBody(readQuery(url)));
  }) as FetchLike & { calls: string[] };
  fn.calls = calls;
  return fn;
};

const noSleep = async () => {};

describe('splitBatches', () => {
  it('글자 수 상한 안에서 묶는다', () => {
    expect(splitBatches(['aaa', 'bbb', 'ccc'], 8)).toEqual([[0, 1], [2]]);
  });

  it('상한보다 긴 항목은 혼자 한 배치가 된다', () => {
    expect(splitBatches(['aa', 'x'.repeat(50), 'bb'], 10)).toEqual([[0], [1], [2]]);
  });

  it('빈 입력은 빈 배열', () => {
    expect(splitBatches([], 100)).toEqual([]);
  });
});

describe('parseTranslateResponse', () => {
  it('조각들을 이어 붙인다', () => {
    const raw = [[['안녕 ', 'Hi ', null], ['세상', 'world', null]], null, 'en'];
    expect(parseTranslateResponse(raw)).toBe('안녕 세상');
  });

  it('형식이 다르면 빈 문자열', () => {
    expect(parseTranslateResponse(null)).toBe('');
    expect(parseTranslateResponse({ nope: 1 })).toBe('');
  });
});

describe('createGoogleTranslator', () => {
  it('여러 배치에 걸쳐도 순서를 지켜 돌려준다', async () => {
    const fetchFn = fakeFetch();
    const translator = createGoogleTranslator(fetchFn, { maxChars: 8, sleep: noSleep });

    const result = await translator.translate(['one', 'two', 'three'], 'en', 'ko');

    expect(result).toEqual(['ONE', 'TWO', 'THREE']);
    expect(fetchFn.calls).toHaveLength(2);
  });

  it('요청 URL에 원문·대상 언어와 텍스트를 담는다', async () => {
    const fetchFn = fakeFetch();
    const translator = createGoogleTranslator(fetchFn, { sleep: noSleep });

    await translator.translate(['hello'], 'en', 'ko');

    const url = new URL(fetchFn.calls[0] ?? '');
    expect(url.searchParams.get('sl')).toBe('en');
    expect(url.searchParams.get('tl')).toBe('ko');
    expect(url.searchParams.get('q')).toBe('hello');
  });

  it('줄 수가 어긋나면 항목별로 다시 부른다', async () => {
    const calls: string[] = [];
    const fetchFn: FetchLike = async (url: string) => {
      calls.push(url);
      const q = readQuery(url);
      // 여러 줄 요청에는 줄이 뭉개진 응답을 준다.
      if (q.includes('\n')) return okResponse([[['뭉개짐', q, null]], null, 'en']);
      return okResponse(fakeBody(q));
    };
    const translator = createGoogleTranslator(fetchFn, { sleep: noSleep });

    const result = await translator.translate(['one', 'two'], 'en', 'ko');

    expect(result).toEqual(['ONE', 'TWO']);
    expect(calls).toHaveLength(3);
  });

  it('실패한 요청을 다시 시도한다', async () => {
    let attempts = 0;
    const fetchFn: FetchLike = async (url: string) => {
      attempts += 1;
      if (attempts < 3) throw new Error('network');
      return okResponse(fakeBody(readQuery(url)));
    };
    const sleep = vi.fn(noSleep);
    const translator = createGoogleTranslator(fetchFn, { retries: 2, sleep });

    expect(await translator.translate(['hi'], 'en', 'ko')).toEqual(['HI']);
    expect(attempts).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('HTTP 오류 상태도 실패로 보고 다시 시도한다', async () => {
    let attempts = 0;
    const fetchFn: FetchLike = async (url: string) => {
      attempts += 1;
      if (attempts === 1) return { ok: false, status: 429, json: async () => null };
      return okResponse(fakeBody(readQuery(url)));
    };
    const translator = createGoogleTranslator(fetchFn, { sleep: noSleep });

    expect(await translator.translate(['hi'], 'en', 'ko')).toEqual(['HI']);
    expect(attempts).toBe(2);
  });

  it('끝내 실패한 배치는 null로 두고 나머지는 살린다', async () => {
    const fetchFn: FetchLike = async (url: string) => {
      const q = readQuery(url);
      if (q.startsWith('bad')) throw new Error('network');
      return okResponse(fakeBody(q));
    };
    const translator = createGoogleTranslator(fetchFn, { maxChars: 4, retries: 1, sleep: noSleep });

    expect(await translator.translate(['bad', 'good'], 'en', 'ko')).toEqual([null, 'GOOD']);
  });

  it('동시에 3개까지만 부른다', async () => {
    let inFlight = 0;
    let peak = 0;
    const fetchFn: FetchLike = async (url: string) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      return okResponse(fakeBody(readQuery(url)));
    };
    const translator = createGoogleTranslator(fetchFn, { maxChars: 4, sleep: noSleep });

    await translator.translate(['a', 'b', 'c', 'd', 'e', 'f'], 'en', 'ko');

    expect(peak).toBeLessThanOrEqual(3);
  });

  it('이미 취소된 신호면 부르지 않고 중단한다', async () => {
    const fetchFn = fakeFetch();
    const translator = createGoogleTranslator(fetchFn, { sleep: noSleep });
    const controller = new AbortController();
    controller.abort();

    await expect(translator.translate(['hi'], 'en', 'ko', controller.signal)).rejects.toThrow(
      /취소/,
    );
    expect(fetchFn.calls).toHaveLength(0);
  });
});
