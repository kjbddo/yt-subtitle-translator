import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOverlay } from '../src/content/overlay';
import { DEFAULT_PREFS } from '../src/core/types';

const player = () => document.querySelector('.html5-video-player') as HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '<div class="html5-video-player"></div>';
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createOverlay', () => {
  it('마운트하면 플레이어의 자식으로 붙는다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());

    expect(player().querySelector('.yst-overlay')).not.toBeNull();
  });

  it('두 번 마운트해도 하나만 남는다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());
    overlay.mount(player());

    expect(player().querySelectorAll('.yst-overlay')).toHaveLength(1);
  });

  it('자막 글을 넣으면 보이고, null이면 감춘다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());

    overlay.setText('안녕하세요');
    const line = player().querySelector('.yst-line') as HTMLElement;
    expect(line.textContent).toBe('안녕하세요');
    expect(line.style.display).not.toBe('none');

    overlay.setText(null);
    expect(line.style.display).toBe('none');
  });

  it('자막 글의 HTML은 그대로 글자로만 들어간다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());

    overlay.setText('<img src=x onerror=alert(1)>');
    const line = player().querySelector('.yst-line') as HTMLElement;
    expect(line.children).toHaveLength(0);
    expect(line.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('배지는 잠시 보였다가 사라진다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());

    overlay.setBadge('번역 중');
    const badge = player().querySelector('.yst-badge') as HTMLElement;
    expect(badge.textContent).toBe('번역 중');
    expect(badge.style.display).not.toBe('none');

    vi.advanceTimersByTime(4000);
    expect(badge.style.display).toBe('none');
  });

  it('설정을 적용하면 글자 크기와 위치가 바뀐다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());

    overlay.applyPrefs({ ...DEFAULT_PREFS, fontScale: 1.5, bottomPercent: 25 });

    const root = player().querySelector('.yst-overlay') as HTMLElement;
    expect(root.style.bottom).toBe('25%');
    expect(root.style.getPropertyValue('--yst-font-scale')).toBe('1.5');
  });

  it('destroy하면 DOM에서 사라진다', () => {
    const overlay = createOverlay(document);
    overlay.mount(player());
    overlay.destroy();

    expect(player().querySelector('.yst-overlay')).toBeNull();
  });
});
