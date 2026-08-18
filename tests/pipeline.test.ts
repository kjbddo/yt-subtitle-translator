import { describe, expect, it, vi } from 'vitest';
import { runPipeline, type PipelineDeps } from '../src/content/pipeline';
import { DEFAULT_PREFS, type CaptionTrack } from '../src/core/types';

const timedText = {
  events: [
    { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Hello there.' }] },
    { tStartMs: 1000, dDurationMs: 1000, segs: [{ utf8: 'Second line.' }] },
  ],
};

const englishTrack: CaptionTrack = { baseUrl: 'https://y/api/timedtext?v=1', languageCode: 'en' };

const makeDeps = (overrides: Partial<PipelineDeps> = {}): PipelineDeps => ({
  videoId: 'abc',
  prefs: DEFAULT_PREFS,
  getTracks: async () => [englishTrack],
  fetchTimedText: async () => timedText,
  requestTranslation: async (request) => ({
    ok: true,
    cached: false,
    blocks: request.blocks.map((block) => ({ ...block, translated: `[${block.text}]` })),
  }),
  setBadge: () => {},
  signal: new AbortController().signal,
  ...overrides,
});

describe('runPipeline', () => {
  it('자막이 없으면 안내하고 멈춘다', async () => {
    const setBadge = vi.fn();
    const result = await runPipeline(makeDeps({ getTracks: async () => [], setBadge }));

    expect(result).toEqual({ kind: 'none' });
    expect(setBadge).toHaveBeenCalledWith(expect.stringContaining('자막'));
  });

  it('이미 대상 언어면 번역하지 않는다', async () => {
    const requestTranslation = vi.fn();
    const result = await runPipeline(
      makeDeps({
        getTracks: async () => [{ baseUrl: 'u', languageCode: 'ko' }],
        requestTranslation,
      }),
    );

    expect(result).toEqual({ kind: 'already-target' });
    expect(requestTranslation).not.toHaveBeenCalled();
  });

  it('자막을 받아 번역한 블록을 돌려준다', async () => {
    const result = await runPipeline(makeDeps());

    expect(result.kind).toBe('ready');
    expect(result.kind === 'ready' && result.blocks.map((b) => b.translated)).toEqual([
      '[Hello there.]',
      '[Second line.]',
    ]);
  });

  it('timedtext는 json3 형식으로 요청한다', async () => {
    const fetchTimedText = vi.fn(async () => timedText);
    await runPipeline(makeDeps({ fetchTimedText }));

    expect(fetchTimedText).toHaveBeenCalledWith(
      'https://y/api/timedtext?v=1&fmt=json3',
      expect.anything(),
    );
  });

  it('번역 요청에는 영상·트랙·언어 정보가 담긴다', async () => {
    const requestTranslation = vi.fn(async (request) => ({
      ok: true as const,
      cached: false,
      blocks: request.blocks.map((b: { text: string }) => ({ ...b, translated: b.text })),
    }));

    await runPipeline(makeDeps({ requestTranslation }));

    expect(requestTranslation).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TRANSLATE', videoId: 'abc', trackId: 'en', source: 'en', target: 'ko' }),
      expect.anything(),
    );
  });

  it('자막을 가져오지 못하면 오류를 알린다', async () => {
    const setBadge = vi.fn();
    const result = await runPipeline(
      makeDeps({
        fetchTimedText: async () => {
          throw new Error('타임아웃');
        },
        setBadge,
      }),
    );

    expect(result.kind).toBe('error');
    expect(setBadge).toHaveBeenCalledWith(expect.stringContaining('자막'));
  });

  it('자막이 비어 있으면 안내한다', async () => {
    const result = await runPipeline(makeDeps({ fetchTimedText: async () => ({ events: [] }) }));
    expect(result).toEqual({ kind: 'none' });
  });

  it('번역이 실패하면 오류를 알린다', async () => {
    const setBadge = vi.fn();
    const result = await runPipeline(
      makeDeps({
        requestTranslation: async () => ({ ok: false, error: '연결 실패' }),
        setBadge,
      }),
    );

    expect(result).toEqual({ kind: 'error', message: '연결 실패' });
    expect(setBadge).toHaveBeenCalledWith(expect.stringContaining('번역'));
  });

  it('일부만 번역되면 몇 개가 빠졌는지 알린다', async () => {
    const setBadge = vi.fn();
    const result = await runPipeline(
      makeDeps({
        requestTranslation: async (request) => ({
          ok: true,
          cached: false,
          blocks: request.blocks.map((block, index) => ({
            ...block,
            translated: index === 0 ? '[첫째]' : null,
          })),
        }),
        setBadge,
      }),
    );

    expect(result.kind).toBe('ready');
    expect(setBadge).toHaveBeenCalledWith(expect.stringContaining('1'));
  });

  it('중간에 취소되면 aborted로 끝낸다', async () => {
    const controller = new AbortController();
    const result = await runPipeline(
      makeDeps({
        signal: controller.signal,
        getTracks: async () => {
          controller.abort();
          return [englishTrack];
        },
      }),
    );

    expect(result).toEqual({ kind: 'aborted' });
  });
});
