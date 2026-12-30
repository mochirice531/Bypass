/** 把網址裡的內容存成檔案 */
export function giveUrl(url: string, name: string) {
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
}
/** 把內容存成檔案 */
export function giveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  giveUrl(url, name); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const giveJson = (text: string, name: string) => giveBlob(new Blob([text], { type: 'application/json' }), name);
/** 選一個檔案，讀成文字。太大的不讀，傳回 null */
export function askFile(most: number, done: (text: string | null) => void) {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,application/json';
  i.onchange = async () => { const f = i.files?.[0]; if (f) done(f.size <= most ? await f.text() : null); };
  i.click();
}
