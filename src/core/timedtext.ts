import type { Cue } from './types';

const FALLBACK_DURATION = 4;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** 유튜브 timedtext(fmt=json3) 응답을 Cue 목록으로 바꾼다. */
export function parseJson3(raw: unknown): Cue[] {
  const events = isRecord(raw) ? raw['events'] : undefined;
  if (!Array.isArray(events)) return [];

  const partial: { start: number; end: number | null; text: string }[] = [];
  for (const event of events) {
    if (!isRecord(event)) continue;
    const start = toSeconds(event['tStartMs']);
    if (start === null) continue;

    const text = readText(event['segs']);
    if (text === '') continue;

    const duration = toSeconds(event['dDurationMs']);
    partial.push({ start, end: duration === null ? null : start + duration, text });
  }

  partial.sort((a, b) => a.start - b.start);

  return partial.map((cue, index) => ({
    start: cue.start,
    end: cue.end ?? (partial[index + 1]?.start ?? cue.start + FALLBACK_DURATION),
    text: cue.text,
  }));
}

function readText(segs: unknown): string {
  if (!Array.isArray(segs)) return '';
  const joined = segs
    .map((seg) => (isRecord(seg) && typeof seg['utf8'] === 'string' ? seg['utf8'] : ''))
    .join('');
  return decodeEntities(joined).replace(/\s+/g, ' ').trim();
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith('#')) {
      const code = body.startsWith('#x') || body.startsWith('#X')
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[body.toLowerCase()] ?? match;
  });
}

function toSeconds(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value / 1000 : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
