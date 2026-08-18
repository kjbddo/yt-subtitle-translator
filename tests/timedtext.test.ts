import { describe, expect, it } from 'vitest';
import { parseJson3 } from '../src/core/timedtext';

describe('parseJson3', () => {
  it('segs를 이어 붙이고 시각을 초로 바꾼다', () => {
    const raw = {
      events: [
        { tStartMs: 1500, dDurationMs: 2000, segs: [{ utf8: 'Hello ' }, { utf8: 'world' }] },
      ],
    };
    expect(parseJson3(raw)).toEqual([{ start: 1.5, end: 3.5, text: 'Hello world' }]);
  });

  it('빈 cue와 줄바꿈만 있는 cue는 버린다', () => {
    const raw = {
      events: [
        { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: '\n' }] },
        { tStartMs: 1000, dDurationMs: 1000, segs: [] },
        { tStartMs: 2000, dDurationMs: 1000, segs: [{ utf8: 'ok' }] },
      ],
    };
    expect(parseJson3(raw)).toEqual([{ start: 2, end: 3, text: 'ok' }]);
  });

  it('길이가 없으면 다음 cue 시작까지를 길이로 본다', () => {
    const raw = {
      events: [
        { tStartMs: 0, segs: [{ utf8: 'a' }] },
        { tStartMs: 2000, segs: [{ utf8: 'b' }] },
      ],
    };
    const cues = parseJson3(raw);
    expect(cues[0]).toEqual({ start: 0, end: 2, text: 'a' });
  });

  it('길이가 없는 마지막 cue는 4초로 둔다', () => {
    const raw = { events: [{ tStartMs: 1000, segs: [{ utf8: 'last' }] }] };
    expect(parseJson3(raw)[0]?.end).toBe(5);
  });

  it('HTML 엔티티를 되돌린다', () => {
    const raw = { events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Tom &amp; Jerry&#39;s' }] }] };
    expect(parseJson3(raw)[0]?.text).toBe("Tom & Jerry's");
  });

  it('줄바꿈은 공백 하나로 정리한다', () => {
    const raw = { events: [{ tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'one\ntwo' }] }] };
    expect(parseJson3(raw)[0]?.text).toBe('one two');
  });

  it('events가 없거나 형식이 다르면 빈 배열', () => {
    expect(parseJson3({})).toEqual([]);
    expect(parseJson3(null)).toEqual([]);
    expect(parseJson3({ events: 'nope' })).toEqual([]);
  });

  it('시작 시각이 뒤죽박죽이면 정렬해서 돌려준다', () => {
    const raw = {
      events: [
        { tStartMs: 3000, dDurationMs: 1000, segs: [{ utf8: 'b' }] },
        { tStartMs: 1000, dDurationMs: 1000, segs: [{ utf8: 'a' }] },
      ],
    };
    expect(parseJson3(raw).map((c) => c.text)).toEqual(['a', 'b']);
  });
});
