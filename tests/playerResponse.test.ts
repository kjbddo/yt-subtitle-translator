import { describe, expect, it } from 'vitest';
import { extractPlayerResponse, readCaptionTracks } from '../src/core/playerResponse';

describe('extractPlayerResponse', () => {
  it('var 선언 형태의 JSON을 뽑아낸다', () => {
    const html = `<script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"abc"}};</script>`;
    expect(extractPlayerResponse(html)).toEqual({ videoDetails: { videoId: 'abc' } });
  });

  it('문자열 안의 중괄호에 속지 않는다', () => {
    const html = `var ytInitialPlayerResponse = {"title":"a } b","ok":true};var x=1;`;
    expect(extractPlayerResponse(html)).toEqual({ title: 'a } b', ok: true });
  });

  it('이스케이프된 따옴표를 문자열의 끝으로 보지 않는다', () => {
    const html = `var ytInitialPlayerResponse = {"title":"say \\" } end","ok":true};`;
    expect(extractPlayerResponse(html)).toEqual({ title: 'say " } end', ok: true });
  });

  it('선언이 없으면 null', () => {
    expect(extractPlayerResponse('<html></html>')).toBeNull();
  });

  it('JSON이 깨져 있으면 null', () => {
    expect(extractPlayerResponse('var ytInitialPlayerResponse = {broken')).toBeNull();
  });
});

describe('readCaptionTracks', () => {
  const withTracks = (tracks: unknown) => ({
    captions: { playerCaptionsTracklistRenderer: { captionTracks: tracks } },
  });

  it('자막 트랙을 정규화한다', () => {
    const pr = withTracks([
      { baseUrl: 'https://y/t?v=1', languageCode: 'en', kind: 'asr', name: { simpleText: 'English (auto)' } },
    ]);
    expect(readCaptionTracks(pr)).toEqual([
      { baseUrl: 'https://y/t?v=1', languageCode: 'en', kind: 'asr', name: 'English (auto)' },
    ]);
  });

  it('name이 runs 형태여도 읽는다', () => {
    const pr = withTracks([
      { baseUrl: 'u', languageCode: 'ja', name: { runs: [{ text: '日本語' }] } },
    ]);
    expect(readCaptionTracks(pr)[0]?.name).toBe('日本語');
  });

  it('baseUrl이나 languageCode가 없는 항목은 버린다', () => {
    const pr = withTracks([{ languageCode: 'en' }, { baseUrl: 'u' }, { baseUrl: 'v', languageCode: 'de' }]);
    expect(readCaptionTracks(pr)).toHaveLength(1);
  });

  it('캡션 정보가 없으면 빈 배열', () => {
    expect(readCaptionTracks({})).toEqual([]);
    expect(readCaptionTracks(null)).toEqual([]);
  });
});
