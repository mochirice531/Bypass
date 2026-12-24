/** 每個鐵路系統一份主題。加入新系統時新增一份，不改元件。 */
export interface Theme {
  id: string;
  vars: Record<`--${string}`, string>;
  labelAngle: number;
  /** 吊掛燈箱與告示牌的顏色也放在 vars */
  stationBox: { w: number; h: number; r: number; stroke: number };
}
export const taipeiMetro: Theme = {
  id: 'taipei-metro',
  vars: { '--line': '#E3002C', '--on-line': '#FFFFFF', '--sign': '#333333', '--board': '#F9D616', '--board-blue': '#2B6CB4' },
  labelAngle: -45,
  stationBox: { w: 34, h: 38, r: 7, stroke: 3.5 },
};
