import { describe, expect, it } from 'vitest';
import { findActiveBlock } from '../src/core/activeBlock';
import type { Block } from '../src/core/types';

const block = (start: number, end: number): Block => ({ start, end, text: 'x', cueCount: 1 });

const blocks: Block[] = [block(0, 2), block(3, 5), block(10, 12)];

describe('findActiveBlock', () => {
  it('구간 안이면 그 인덱스', () => {
    expect(findActiveBlock(blocks, 4)).toBe(1);
  });

  it('블록 사이 빈 구간이면 -1', () => {
    expect(findActiveBlock(blocks, 2.5)).toBe(-1);
  });

  it('첫 블록보다 앞이면 -1', () => {
    expect(findActiveBlock(blocks, -1)).toBe(-1);
  });

  it('마지막 블록보다 뒤면 -1', () => {
    expect(findActiveBlock(blocks, 99)).toBe(-1);
  });

  it('시작 시각은 포함하고 끝 시각은 포함하지 않는다', () => {
    expect(findActiveBlock(blocks, 3)).toBe(1);
    expect(findActiveBlock(blocks, 5)).toBe(-1);
  });

  it('빈 목록이면 -1', () => {
    expect(findActiveBlock([], 1)).toBe(-1);
  });

  it('블록이 많아도 맞는 인덱스를 찾는다', () => {
    const many = Array.from({ length: 100 }, (_, i) => block(i * 10, i * 10 + 5));
    expect(findActiveBlock(many, 733)).toBe(73);
    expect(findActiveBlock(many, 738)).toBe(-1);
  });
});
