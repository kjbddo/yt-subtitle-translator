import type { Prefs } from '../core/types';

const BADGE_MS = 4000;

export interface Overlay {
  mount(player: Element): void;
  setText(text: string | null): void;
  setBadge(text: string | null): void;
  applyPrefs(prefs: Prefs): void;
  destroy(): void;
}

/**
 * 플레이어 위에 번역 자막을 그리는 오버레이.
 * 글은 textContent로만 넣어 페이지의 HTML로 해석될 여지를 두지 않는다.
 */
export function createOverlay(doc: Document): Overlay {
  const root = doc.createElement('div');
  root.className = 'yst-overlay';
  Object.assign(root.style, {
    position: 'absolute',
    left: '0',
    right: '0',
    bottom: '12%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    pointerEvents: 'none',
    zIndex: '60',
    textAlign: 'center',
  } satisfies Partial<CSSStyleDeclaration>);
  root.style.setProperty('--yst-font-scale', '1');

  const badge = doc.createElement('div');
  badge.className = 'yst-badge';
  Object.assign(badge.style, {
    display: 'none',
    padding: '2px 8px',
    borderRadius: '4px',
    background: 'rgba(0, 0, 0, 0.72)',
    color: '#ffd479',
    font: '500 13px/1.4 system-ui, sans-serif',
  } satisfies Partial<CSSStyleDeclaration>);

  const line = doc.createElement('div');
  line.className = 'yst-line';
  Object.assign(line.style, {
    display: 'none',
    maxWidth: '86%',
    padding: '4px 12px',
    borderRadius: '6px',
    background: 'rgba(0, 0, 0, 0.72)',
    color: '#fff',
    fontFamily: 'system-ui, sans-serif',
    fontWeight: '500',
    fontSize: 'calc(22px * var(--yst-font-scale, 1))',
    lineHeight: '1.35',
    textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
    whiteSpace: 'pre-wrap',
  } satisfies Partial<CSSStyleDeclaration>);

  root.append(badge, line);

  let badgeTimer: ReturnType<typeof setTimeout> | null = null;

  return {
    mount(player) {
      if (root.parentElement === player) return;
      if (getComputedStyle(player).position === 'static') {
        (player as HTMLElement).style.position = 'relative';
      }
      player.appendChild(root);
    },

    setText(text) {
      if (text === null || text.trim() === '') {
        line.style.display = 'none';
        line.textContent = '';
        return;
      }
      line.textContent = text;
      line.style.display = 'block';
    },

    setBadge(text) {
      if (badgeTimer !== null) clearTimeout(badgeTimer);
      if (text === null) {
        badge.style.display = 'none';
        badge.textContent = '';
        return;
      }
      badge.textContent = text;
      badge.style.display = 'block';
      badgeTimer = setTimeout(() => {
        badge.style.display = 'none';
      }, BADGE_MS);
    },

    applyPrefs(prefs) {
      root.style.bottom = `${prefs.bottomPercent}%`;
      root.style.setProperty('--yst-font-scale', String(prefs.fontScale));
    },

    destroy() {
      if (badgeTimer !== null) clearTimeout(badgeTimer);
      badgeTimer = null;
      root.remove();
    },
  };
}
