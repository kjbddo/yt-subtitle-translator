import { describe, expect, it } from 'vitest';
import { pickCaptionTrack } from '../src/core/trackSelect';
import type { CaptionTrack } from '../src/core/types';

const track = (languageCode: string, kind?: string): CaptionTrack => ({
  baseUrl: `https://y/${languageCode}${kind ?? ''}`,
  languageCode,
  ...(kind ? { kind } : {}),
});

describe('pickCaptionTrack', () => {
  it('트랙이 없으면 none', () => {
    expect(pickCaptionTrack([], 'ko')).toEqual({ kind: 'none' });
  });

  it('대상 언어 트랙만 있으면 already-target', () => {
    expect(pickCaptionTrack([track('ko')], 'ko')).toEqual({ kind: 'already-target' });
  });

  it('대상 언어 트랙이 있어도 다른 언어가 있으면 그쪽을 번역한다', () => {
    const result = pickCaptionTrack([track('ko'), track('en')], 'ko');
    expect(result).toEqual({ kind: 'ok', track: track('en') });
  });

  it('수동 자막을 자동 생성 자막보다 먼저 고른다', () => {
    const manual = track('ja');
    const result = pickCaptionTrack([track('en', 'asr'), manual], 'ko');
    expect(result).toEqual({ kind: 'ok', track: manual });
  });

  it('수동 자막이 여럿이면 영어를 먼저 고른다', () => {
    const english = track('en');
    const result = pickCaptionTrack([track('de'), english], 'ko');
    expect(result).toEqual({ kind: 'ok', track: english });
  });

  it('자동 생성 자막만 있으면 그것을 고른다', () => {
    const asr = track('fr', 'asr');
    expect(pickCaptionTrack([asr], 'ko')).toEqual({ kind: 'ok', track: asr });
  });

  it('지역 코드가 붙어 있어도 같은 언어로 본다', () => {
    expect(pickCaptionTrack([track('ko-KR')], 'ko')).toEqual({ kind: 'already-target' });
  });

  it('대상 언어 비교는 대소문자를 가리지 않는다', () => {
    expect(pickCaptionTrack([track('KO')], 'ko')).toEqual({ kind: 'already-target' });
  });
});

describe('trackIdOf', () => {
  it('언어 코드로 트랙을 구분한다', async () => {
    const { trackIdOf } = await import('../src/core/trackSelect');
    expect(trackIdOf(track('en'))).toBe('en');
  });

  it('자동 생성 자막은 접미사로 구분한다', async () => {
    const { trackIdOf } = await import('../src/core/trackSelect');
    expect(trackIdOf(track('en', 'asr'))).toBe('en.asr');
  });
});
