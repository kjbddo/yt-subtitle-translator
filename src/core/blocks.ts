import type { Block, Cue } from './types';

export interface BlockOptions {
  /** 한 블록에 담을 최대 글자 수. */
  maxChars?: number;
  /** 이 간격(초)보다 멀리 떨어진 cue는 다른 블록으로 본다. */
  maxGap?: number;
}

const DEFAULTS = { maxChars: 180, maxGap: 1.2 } as const;

/** 문장 끝으로 볼 수 있는 마무리인지. 말줄임표는 문장이 이어지는 것으로 본다. */
function endsSentence(text: string): boolean {
  if (/(\.\.\.|…)["')\]]?$/.test(text)) return false;
  return /[.!?。！？]["')\]]?$/.test(text);
}

function clean(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * 짧은 cue들을 번역하기 좋은 문장 블록으로 묶는다.
 * 문장 부호, 글자 수 상한, cue 사이 간격 중 하나라도 걸리면 끊는다.
 */
export function buildBlocks(cues: Cue[], options: BlockOptions = {}): Block[] {
  const maxChars = options.maxChars ?? DEFAULTS.maxChars;
  const maxGap = options.maxGap ?? DEFAULTS.maxGap;

  const blocks: Block[] = [];
  let current: Block | null = null;

  const flush = () => {
    if (current !== null) blocks.push(current);
    current = null;
  };

  let previousEnd: number | null = null;

  for (const cue of cues) {
    const text = clean(cue.text);
    if (text === '') continue;

    if (current !== null) {
      const gap = previousEnd === null ? 0 : cue.start - previousEnd;
      const wouldExceed = current.text.length + 1 + text.length > maxChars;
      if (gap > maxGap || wouldExceed) flush();
    }

    if (current === null) {
      current = { start: cue.start, end: cue.end, text, cueCount: 1 };
    } else {
      current.text = `${current.text} ${text}`;
      current.end = cue.end;
      current.cueCount += 1;
    }

    previousEnd = cue.end;
    if (endsSentence(text)) flush();
  }

  flush();
  return blocks;
}
