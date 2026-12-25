/** 可以轉乘的路線：代號與代表色。沒有把握的代表色用灰色 */
export interface Link { code: string; name: string; color: string; ink: string; /** 圓形的路線標（阪急） */ ring?: true }
export const L = {
  R: { code: 'R', name: '淡水信義線', color: '#E3002C', ink: '#fff' },
  BR: { code: 'BR', name: '文湖線', color: '#C48C31', ink: '#fff' },
  G: { code: 'G', name: '松山新店線', color: '#008659', ink: '#fff' },
  O: { code: 'O', name: '中和新蘆線', color: '#F8B61C', ink: '#111' },
  BL: { code: 'BL', name: '板南線', color: '#0070BD', ink: '#fff' },
  Y: { code: 'Y', name: '環狀線', color: '#FFDB00', ink: '#111' },
  LG: { code: 'LG', name: '萬大線', color: '#A5CD39', ink: '#111' },
  RX: { code: 'R', name: '新北投支線', color: '#FD92A3', ink: '#111' },
  GX: { code: 'G', name: '小碧潭支線', color: '#CEDC00', ink: '#111' },
  A: { code: 'A', name: '桃園機場捷運', color: '#5C5C5C', ink: '#fff' },
  V: { code: 'V', name: '淡海輕軌', color: '#5C5C5C', ink: '#fff' },
} satisfies Record<string, Link>;
