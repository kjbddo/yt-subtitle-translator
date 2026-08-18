import { describe, expect, it } from 'vitest';
import { buildBlocks } from '../src/core/blocks';
import type { Cue } from '../src/core/types';

const cue = (start: number, end: number, text: string): Cue => ({ start, end, text });

describe('buildBlocks', () => {
  it('빈 입력은 빈 배열', () => {
    expect(buildBlocks([])).toEqual([]);
  });

  it('문장 부호로 끝나면 블록을 끊는다', () => {
    const blocks = buildBlocks([
      cue(0, 1, 'Hello there.'),
      cue(1, 2, 'How are you'),
      cue(2, 3, 'today?'),
    ]);
    expect(blocks.map((b) => b.text)).toEqual(['Hello there.', 'How are you today?']);
  });

  it('블록의 시각은 포함된 cue의 처음과 끝', () => {
    const blocks = buildBlocks([cue(1.5, 2, 'a'), cue(2, 4.25, 'b.')]);
    expect(blocks[0]).toEqual({ start: 1.5, end: 4.25, text: 'a b.', cueCount: 2 });
  });

  it('문장 부호가 없어도 maxChars를 넘으면 끊는다', () => {
    const blocks = buildBlocks([cue(0, 1, 'aaaa'), cue(1, 2, 'bbbb'), cue(2, 3, 'cccc')], {
      maxChars: 9,
    });
    expect(blocks.map((b) => b.text)).toEqual(['aaaa bbbb', 'cccc']);
  });

  it('cue 사이 간격이 크면 다른 블록으로 끊는다', () => {
    const blocks = buildBlocks([cue(0, 1, 'first'), cue(5, 6, 'second')], { maxGap: 1.2 });
    expect(blocks.map((b) => b.text)).toEqual(['first', 'second']);
  });

  it('여러 공백과 줄바꿈은 공백 하나로 정리한다', () => {
    const blocks = buildBlocks([cue(0, 1, '  spaced   out \n now.  ')]);
    expect(blocks[0]?.text).toBe('spaced out now.');
  });

  it('말줄임표로 끝나는 cue는 문장 끝으로 보지 않는다', () => {
    const blocks = buildBlocks([cue(0, 1, 'wait...'), cue(1, 2, 'for it.')]);
    expect(blocks.map((b) => b.text)).toEqual(['wait... for it.']);
  });

  it('텍스트가 비어 있는 cue는 건너뛴다', () => {
    const blocks = buildBlocks([cue(0, 1, '  '), cue(1, 2, 'only this.')]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.cueCount).toBe(1);
  });
});
