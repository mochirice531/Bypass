/** 畫面偏好，不放進進度檔 */
export const FOLK = 'kuaiman-folk', AIRY = 'kuaiman-airy', AMBIENT = 'kuaiman-ambient', MUTE = 'bypass-mute', LAYOUT = 'bypass-net', /** 跳過了新手教學 */ SKIP = 'bypass-skip';
export const readPref = (key: string, normal: boolean) => { try { const v = localStorage.getItem(key); return v === null ? normal : v === '1'; } catch { return normal; } };
export const savePref = (key: string, v: boolean) => { try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* 不能存就只在這次有效 */ } };
