import { describe, expect, it } from 'vitest';
import { normalizePrefs } from '../src/core/prefs';
import { DEFAULT_PREFS } from '../src/core/types';

describe('normalizePrefs', () => {
  it('빈 값이면 기본값', () => {
    expect(normalizePrefs(undefined)).toEqual(DEFAULT_PREFS);
    expect(normalizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(normalizePrefs({})).toEqual(DEFAULT_PREFS);
  });

  it('주어진 값을 받아들인다', () => {
    expect(normalizePrefs({ enabled: false, targetLang: 'ja', fontScale: 1.4, bottomPercent: 20 }))
      .toEqual({ enabled: false, targetLang: 'ja', fontScale: 1.4, bottomPercent: 20 });
  });

  it('타입이 맞지 않는 값은 무시하고 기본값을 쓴다', () => {
    expect(normalizePrefs({ enabled: 'yes', targetLang: 7, fontScale: 'big' })).toEqual(DEFAULT_PREFS);
  });

  it('글자 배율과 위치는 허용 범위로 자른다', () => {
    expect(normalizePrefs({ fontScale: 9 }).fontScale).toBe(2);
    expect(normalizePrefs({ fontScale: 0.1 }).fontScale).toBe(0.6);
    expect(normalizePrefs({ bottomPercent: -5 }).bottomPercent).toBe(0);
    expect(normalizePrefs({ bottomPercent: 200 }).bottomPercent).toBe(60);
  });

  it('언어 코드는 소문자로 맞춘다', () => {
    expect(normalizePrefs({ targetLang: 'KO' }).targetLang).toBe('ko');
  });
});
