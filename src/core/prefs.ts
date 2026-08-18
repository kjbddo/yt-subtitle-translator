import { DEFAULT_PREFS, type Prefs } from './types';

const FONT_SCALE = { min: 0.6, max: 2 } as const;
const BOTTOM_PERCENT = { min: 0, max: 60 } as const;

/** 저장소에서 읽은 값을 믿을 수 있는 설정 객체로 바꾼다. */
export function normalizePrefs(raw: unknown): Prefs {
  const record = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};

  const enabled = typeof record['enabled'] === 'boolean' ? record['enabled'] : DEFAULT_PREFS.enabled;
  const targetLang =
    typeof record['targetLang'] === 'string' && record['targetLang'].trim() !== ''
      ? record['targetLang'].trim().toLowerCase()
      : DEFAULT_PREFS.targetLang;

  return {
    enabled,
    targetLang,
    fontScale: clampNumber(record['fontScale'], DEFAULT_PREFS.fontScale, FONT_SCALE.min, FONT_SCALE.max),
    bottomPercent: clampNumber(
      record['bottomPercent'],
      DEFAULT_PREFS.bottomPercent,
      BOTTOM_PERCENT.min,
      BOTTOM_PERCENT.max,
    ),
  };
}

function clampNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}
