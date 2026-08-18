import { normalizePrefs } from '../core/prefs';
import { mountOptions } from './mount';

const root = document.getElementById('app');

if (root !== null) {
  void mountOptions(root, {
    loadPrefs: async () => normalizePrefs((await chrome.storage.sync.get('prefs'))['prefs']),
    savePrefs: async (prefs) => {
      await chrome.storage.sync.set({ prefs });
    },
    clearCache: async () => {
      const response = (await chrome.runtime.sendMessage({ type: 'CLEAR_CACHE' })) as
        | { ok: boolean; error?: string }
        | undefined;
      if (response === undefined || !response.ok) {
        throw new Error(response?.error ?? '캐시를 비우지 못했습니다');
      }
    },
  });
}
