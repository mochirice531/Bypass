import { isFlow, SCENARIOS, type FlowId } from './scenarios.ts';

/** 這次開啟的是哪一種客流。換客流會重新載入頁面，所以執行中不會改變 */
const KEY = 'kuaiman-flow';
const read = (): FlowId => {
  try {
    const q = new URLSearchParams(location.search).get('flow'); // 網址優先，供測試使用
    const v = q ?? localStorage.getItem(KEY);
    return isFlow(v) ? v : 'packed';
  } catch { return 'packed'; } // 測試環境沒有網址與儲存空間
};
export const scenario = SCENARIOS[read()];
export const { line, level } = scenario;

export function switchFlow(id: FlowId) {
  const url = new URL(location.href);
  try { localStorage.setItem(KEY, id); url.searchParams.delete('flow'); } catch { url.searchParams.set('flow', id); }
  if (url.href === location.href) location.reload(); else location.replace(url);
}
