import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountOptions } from '../src/options/mount';
import { DEFAULT_PREFS } from '../src/core/types';

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
});

const app = () => document.getElementById('app') as HTMLElement;
const control = <T extends HTMLElement>(name: string): T =>
  app().querySelector(`[data-field="${name}"]`) as T;

describe('mountOptions', () => {
  it('저장된 설정을 화면에 채운다', async () => {
    await mountOptions(app(), {
      loadPrefs: async () => ({ ...DEFAULT_PREFS, targetLang: 'ja', fontScale: 1.5, bottomPercent: 20, enabled: false }),
      savePrefs: async () => {},
      clearCache: async () => {},
    });

    expect(control<HTMLSelectElement>('targetLang').value).toBe('ja');
    expect(control<HTMLInputElement>('fontScale').value).toBe('1.5');
    expect(control<HTMLInputElement>('bottomPercent').value).toBe('20');
    expect(control<HTMLInputElement>('enabled').checked).toBe(false);
  });

  it('값을 바꾸면 정규화해서 저장한다', async () => {
    const savePrefs = vi.fn(async () => {});
    await mountOptions(app(), {
      loadPrefs: async () => DEFAULT_PREFS,
      savePrefs,
      clearCache: async () => {},
    });

    const select = control<HTMLSelectElement>('targetLang');
    select.value = 'ja';
    select.dispatchEvent(new Event('change'));

    expect(savePrefs).toHaveBeenCalledWith({ ...DEFAULT_PREFS, targetLang: 'ja' });
  });

  it('캐시 비우기 버튼을 누르면 캐시를 지운다', async () => {
    const clearCache = vi.fn(async () => {});
    await mountOptions(app(), {
      loadPrefs: async () => DEFAULT_PREFS,
      savePrefs: async () => {},
      clearCache,
    });

    control<HTMLButtonElement>('clearCache').click();
    await Promise.resolve();

    expect(clearCache).toHaveBeenCalled();
  });
});
