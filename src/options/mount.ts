import { normalizePrefs } from '../core/prefs';
import type { Prefs } from '../core/types';

export interface OptionsDeps {
  loadPrefs: () => Promise<Prefs>;
  savePrefs: (prefs: Prefs) => Promise<void>;
  clearCache: () => Promise<void>;
}

const LANGUAGES: [string, string][] = [
  ['ko', '한국어'],
  ['en', 'English'],
  ['ja', '日本語'],
  ['zh-CN', '中文(简体)'],
  ['zh-TW', '中文(繁體)'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['ru', 'Русский'],
  ['vi', 'Tiếng Việt'],
  ['id', 'Bahasa Indonesia'],
  ['pt', 'Português'],
];

/** 옵션 화면을 그리고 저장소와 연결한다. */
export async function mountOptions(root: HTMLElement, deps: OptionsDeps): Promise<void> {
  const doc = root.ownerDocument;
  const prefs = await deps.loadPrefs();

  root.textContent = '';
  root.append(
    heading(doc, 'YouTube 자막 번역 설정'),
    row(doc, '번역 켜기', checkbox(doc, 'enabled', prefs.enabled)),
    row(doc, '대상 언어', languageSelect(doc, prefs.targetLang)),
    row(doc, '글자 크기', range(doc, 'fontScale', prefs.fontScale, 0.6, 2, 0.1)),
    row(doc, '아래에서 위치(%)', range(doc, 'bottomPercent', prefs.bottomPercent, 0, 60, 1)),
    cacheRow(doc, deps),
  );

  const read = (): Prefs =>
    normalizePrefs({
      enabled: field<HTMLInputElement>(root, 'enabled').checked,
      targetLang: field<HTMLSelectElement>(root, 'targetLang').value,
      fontScale: Number(field<HTMLInputElement>(root, 'fontScale').value),
      bottomPercent: Number(field<HTMLInputElement>(root, 'bottomPercent').value),
    });

  for (const name of ['enabled', 'targetLang', 'fontScale', 'bottomPercent']) {
    const element = field<HTMLElement>(root, name);
    element.addEventListener('change', () => {
      void deps.savePrefs(read());
    });
  }
}

function field<T extends HTMLElement>(root: HTMLElement, name: string): T {
  const found = root.querySelector(`[data-field="${name}"]`);
  if (found === null) throw new Error(`설정 항목을 찾지 못했습니다: ${name}`);
  return found as T;
}

function heading(doc: Document, text: string): HTMLElement {
  const element = doc.createElement('h1');
  element.textContent = text;
  element.style.font = '600 20px/1.4 system-ui, sans-serif';
  return element;
}

function row(doc: Document, label: string, control: HTMLElement): HTMLElement {
  const wrapper = doc.createElement('label');
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.gap = '12px';
  wrapper.style.margin = '12px 0';
  wrapper.style.font = '400 14px/1.5 system-ui, sans-serif';

  const text = doc.createElement('span');
  text.textContent = label;
  text.style.minWidth = '140px';

  wrapper.append(text, control);
  return wrapper;
}

function checkbox(doc: Document, name: string, checked: boolean): HTMLInputElement {
  const input = doc.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.dataset['field'] = name;
  return input;
}

function range(
  doc: Document,
  name: string,
  value: number,
  min: number,
  max: number,
  step: number,
): HTMLElement {
  const wrapper = doc.createElement('span');
  wrapper.style.display = 'inline-flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.gap = '8px';

  const input = doc.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  input.dataset['field'] = name;

  const readout = doc.createElement('span');
  readout.textContent = String(value);
  input.addEventListener('input', () => {
    readout.textContent = input.value;
  });

  wrapper.append(input, readout);
  return wrapper;
}

function languageSelect(doc: Document, current: string): HTMLSelectElement {
  const select = doc.createElement('select');
  select.dataset['field'] = 'targetLang';
  for (const [code, label] of LANGUAGES) {
    const option = doc.createElement('option');
    option.value = code.toLowerCase();
    option.textContent = `${label} (${code})`;
    select.append(option);
  }
  select.value = current.toLowerCase();
  return select;
}

function cacheRow(doc: Document, deps: OptionsDeps): HTMLElement {
  const wrapper = doc.createElement('div');
  wrapper.style.margin = '20px 0 0';

  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = '번역 캐시 비우기';
  button.dataset['field'] = 'clearCache';

  const status = doc.createElement('span');
  status.style.marginLeft = '10px';
  status.style.font = '400 13px/1.5 system-ui, sans-serif';

  button.addEventListener('click', () => {
    void deps.clearCache().then(
      () => {
        status.textContent = '비웠습니다';
      },
      () => {
        status.textContent = '비우지 못했습니다';
      },
    );
  });

  wrapper.append(button, status);
  return wrapper;
}
