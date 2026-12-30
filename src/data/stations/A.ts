import { L, type Link } from '../links.ts';
import { stations } from './stations.ts';

/** 桃園機場捷運。站名、英文、里程（公里）：依維基百科整理。A14 第三航廈與 A23 中壢還沒通車，不列入。[站號, 站名, 英文, 與前站距離] */
export const A_STATIONS = stations([
  ['1', '台北車站', 'Taipei Main Station', 0],
  ['2', '三重', 'Sanchong', 4.24],
  ['3', '新北產業園區', 'New Taipei Industrial Park', 3.49],
  ['4', '新莊副都心', 'Xinzhuang Fuduxin', 1.37],
  ['5', '泰山', 'Taishan', 0.93],
  ['6', '泰山貴和', 'Taishan Guihe', 2.8],
  ['7', '體育大學', 'National Taiwan Sport University', 4.57],
  ['8', '長庚醫院', 'Chang Gung Memorial Hospital', 2.75],
  ['9', '林口', 'Linkou', 1.2],
  ['10', '山鼻', 'Shanbi', 8.4],
  ['11', '坑口', 'Kengkou', 1.97],
  ['12', '機場第一航廈', 'Airport Terminal 1', 3.16],
  ['13', '機場第二航廈', 'Airport Terminal 2', 1.02],
  ['14a', '機場旅館', 'Airport Hotel', 1.33],
  ['15', '大園', 'Dayuan', 1.9],
  ['16', '橫山', 'Hengshan', 2.25],
  ['17', '領航', 'Linghang', 1.58],
  ['18', '高鐵桃園站', 'Taoyuan HSR Station', 1.61],
  ['19', '桃園體育園區', 'Taoyuan Sports Park', 1.74],
  ['20', '興南', 'Xingnan', 2.96],
  ['21', '環北', 'Huanbei', 1.54],
  ['22', '老街溪', 'Laojie River', 0.95],
]);
const HSR: Link = { code: '高鐵', name: '台灣高鐵', color: '#5C5C5C', ink: '#fff' };
/** 站名 → 可轉乘的路線 */
export const A_LINKS: Record<string, Link[]> = { 台北車站: [L.R, L.BL], 三重: [L.O], 新北產業園區: [L.Y], 高鐵桃園站: [HSR] };
/** 車站小知識：依維基百科改寫，只寫確定的內容 */
export const A_FACTS: Record<string, string> = {
  台北車站: '這裡可以辦登機手續、託運行李。地上是台北雙星',
  三重: '其實真正的菜寮在這裡',
  新北產業園區: '為了環狀線，這裡也能預辦登機。',
  體育大學: '重劃區發展最快的車站。',
  長庚醫院: '有 4 條軌道。普通車在這裡停久一點，讓直達車先走。',
  坑口: '旁邊有機廠，列車從外側的軌道進出。',
  機場第二航廈: '直達車的終點。往南的旅客要換普通車。',
  機場旅館: '站號是 A14a，因為 A14 留給還在興建的第三航廈站。',
  高鐵桃園站: '搭高鐵去北車比機捷便宜。',
  桃園體育園區: '棒球場的魅力時刻。',
  環北: '環北路是只中壢外環的北段。',
  老街溪: '中壢人可以說自己有捷運了。',
};
