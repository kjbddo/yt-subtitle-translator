import { clearCache } from '../core/cache';
import { chromeStore } from '../core/chromeStore';
import { handleTranslateMessage, type TranslateRequest } from '../core/translateService';
import { createGoogleTranslator, type FetchLike } from '../core/translator';

const store = chromeStore(chrome.storage.local);
const translator = createGoogleTranslator(fetch as unknown as FetchLike);

function isTranslateRequest(value: unknown): value is TranslateRequest {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return record['type'] === 'TRANSLATE' && Array.isArray(record['blocks']);
}

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (isTranslateRequest(message)) {
    void handleTranslateMessage(message, { store, translator, now: () => Date.now() }).then(
      sendResponse,
    );
    return true;
  }

  if (typeof message === 'object' && message !== null &&
      (message as Record<string, unknown>)['type'] === 'CLEAR_CACHE') {
    void clearCache(store).then(
      () => sendResponse({ ok: true }),
      (error: unknown) => sendResponse({ ok: false, error: String(error) }),
    );
    return true;
  }

  return false;
});
