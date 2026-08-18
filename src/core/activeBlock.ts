import type { Block } from './types';

/**
 * 재생 시각에 걸리는 블록의 인덱스를 이진 탐색으로 찾는다.
 * 시작 시각은 포함하고 끝 시각은 포함하지 않으며, 걸리는 블록이 없으면 -1.
 */
export function findActiveBlock(blocks: Block[], time: number): number {
  let low = 0;
  let high = blocks.length - 1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const block = blocks[mid];
    if (block === undefined) return -1;

    if (time < block.start) high = mid - 1;
    else if (time >= block.end) low = mid + 1;
    else return mid;
  }
  return -1;
}
