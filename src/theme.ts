/** 每個鐵路系統一份主題。加入新系統時新增一份，不改元件。依據寫在「系統風格製作原則.md」 */
export interface Theme {
  id: string;
  /** 吊掛燈箱、告示牌的顏色也放在這裡。--board 是遊戲自己的訊號黃，各系統相同 */
  vars: Record<`--${string}`, string>;
  /** 站名怎麼排：斜排幾度，或直排 */ labels: number | 'upright';
  /** 路線檢視的車站。end：端點站填滿路線色 */ stationBox: { w: number; h: number; r: number; stroke: number; end: boolean };
  /** 運行系統檢視怎麼標停車：黑色長條與白點，或蓋住色帶的白色站框 */ stops: 'pill' | 'frame';
  /** 列車靠哪一側行駛。日本靠左，軌道圖的上下兩股對調 */ keep: 'right' | 'left';
  /** 路線檢視的兩端要不要放路線代號牌 */ endTag: boolean;
  /** 現實中沒有路線代號與站號的系統：畫面上都不寫，路線標改用列車圖形。車站畫成線上的白點（灣區），或朝站名的短橫（倫敦） */ unnumbered?: 'dot' | 'tick';
  /** 站名用哪一種語言顯示；沒有寫就是中文 */ lang?: 'ja';
  /** 告示牌與站牌的樣式，寫在 themes.css */ sign: 'taipei' | 'hankyu' | 'taoyuan' | 'keikyu' | 'bart' | 'london' | 'osaka' | 'own';
}
export const taipeiMetro: Theme = {
  id: 'taipei-metro', sign: 'taipei',
  vars: { '--line': '#E3002C', '--on-line': '#FFFFFF', '--sign': '#333333', '--pick': '#F9D616', '--on-pick': '#111111', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 27, h: 32, r: 6, stroke: 3, end: true }, stops: 'pill', keep: 'right', endTag: true,
};
/** 選單仿出口資訊牌（見 themes.css），其他沿用遊戲的共用樣式，只換成紫色系。顏色是近似值 */
export const taoyuan: Theme = {
  id: 'taoyuan', sign: 'taoyuan',
  vars: { '--line': '#7B3F98', '--on-line': '#FFFFFF', '--sign': '#2E2A38', '--pick': '#7B3F98', '--on-pick': '#FFFFFF', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 30, h: 26, r: 13, stroke: 3, end: true }, stops: 'pill', keep: 'right', endTag: true,
};
/** 深藍的導引牌、紅色的車身。種別各有顏色，路線沒有。顏色是近似值 */
export const keikyu: Theme = {
  id: 'keikyu', sign: 'keikyu', lang: 'ja',
  vars: { '--line': '#1C7FB6', '--on-line': '#FFFFFF', '--sign': '#1F3370', '--pick': '#FFFFFF', '--on-pick': '#1F3370', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 28, h: 28, r: 14, stroke: 3.5, end: false }, stops: 'pill', keep: 'left', endTag: false,
};
/** 深藍的牌子、白字，藍色是車身的藍。選單另外仿整個灣區共用的新標示（見 themes.css）。沒有查到官方色碼，顏色是近似值；不放公司標誌。車站沒有站號，依據見「系統風格製作原則.md」 */
export const bart: Theme = {
  id: 'bart', sign: 'bart',
  vars: { '--line': '#0E7FB8', '--on-line': '#FFFFFF', '--sign': '#0B1F42', '--pick': '#0E7FB8', '--on-pick': '#FFFFFF', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 28, h: 28, r: 14, stroke: 3.5, end: true }, stops: 'pill', keep: 'right', endTag: false, unnumbered: 'dot',
};
/** 深藍的牌子、白字，洋紅是大都會線的顏色。車站是短橫，轉乘站是黑框白圈。沒有查到官方色碼，顏色是近似值；不放圓形標誌，也不用它的字型 */
export const london: Theme = {
  id: 'london', sign: 'london',
  vars: { '--line': '#9B0056', '--on-line': '#FFFFFF', '--sign': '#14234F', '--pick': '#9B0056', '--on-pick': '#FFFFFF', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 26, h: 26, r: 13, stroke: 3.5, end: true }, stops: 'pill', keep: 'left', endTag: false, unnumbered: 'tick',
};
/** 深灰的導引牌、白字，橘紅是環狀線的顏色。沒有查到官方色碼，顏色是近似值；不放公司標誌 */
export const jrOsaka: Theme = {
  id: 'osaka', sign: 'osaka', lang: 'ja',
  vars: { '--line': '#D93A25', '--on-line': '#FFFFFF', '--sign': '#25282C', '--pick': '#D93A25', '--on-pick': '#FFFFFF', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 28, h: 28, r: 14, stroke: 3.5, end: false }, stops: 'pill', keep: 'left', endTag: false,
};
/** 玩家自製的路線：不像任何一家公司，圓角的方框與墨綠色的牌子是遊戲自己的 */
export const own: Theme = {
  id: 'own', sign: 'own',
  vars: { '--line': '#1F6F5C', '--on-line': '#FFFFFF', '--sign': '#23302C', '--pick': '#F9D616', '--on-pick': '#111111', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: -45, stationBox: { w: 26, h: 26, r: 4, stroke: 3, end: true }, stops: 'pill', keep: 'right', endTag: true,
};
/** 主選單與選擇系統的頁面：不屬於任何系統，只用黑白與遊戲自己的訊號黃 */
export const PLAIN: Theme['vars'] = { '--line': '#111111', '--on-line': '#FFFFFF', '--sign': '#222222', '--pick': '#F9D616', '--on-pick': '#111111', '--board': '#F9D616', '--board-blue': '#2B6CB4' };
/** 深色的導引牌、栗紅色的車身。線色與栗紅色沒有官方數值，是近似值 */
export const hankyu: Theme = {
  id: 'hankyu', sign: 'hankyu', lang: 'ja',
  vars: { '--line': '#0068B7', '--on-line': '#FFFFFF', '--sign': '#20232F', '--pick': '#6A2233', '--on-pick': '#FFFFFF', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labels: 'upright', stationBox: { w: 34, h: 34, r: 17, stroke: 3.5, end: false }, stops: 'frame', keep: 'left', endTag: false,
};
