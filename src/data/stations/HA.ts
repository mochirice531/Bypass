import type { Link } from '../links.ts';
import { stations } from './stations.ts';

/** 分岔站是京急蒲田；往横浜的第一站接在後面 */
export const HA_FORK = 6, HA_BRANCH = 10;
/**
 * 空港線，以及開往品川、横浜的一段本線。機場當起點，兩個方向的車才會都在前方分開。
 * 站名、英文、里程（公里）：依維基百科整理。兩座航廈的站名省略「ターミナル」。本線只列空港線的快車會停的站。[站號, 站名, 英文, 與前站距離]
 */
export const HA_STATIONS = stations([
  ['17', '羽田空港第1・第2', 'Haneda Airport Terminal 1・2', 0],
  ['16', '羽田空港第3', 'Haneda Airport Terminal 3', 2],
  ['15', '天空橋', 'Tenkubashi', 1.2],
  ['14', '穴守稲荷', 'Anamori-inari', 0.7],
  ['13', '大鳥居', 'Otorii', 0.7],
  ['12', '糀谷', 'Kojiya', 1],
  ['11', '京急蒲田', 'Keikyu Kamata', 0.9],
  ['08', '平和島', 'Heiwajima', 2.3],
  ['04', '青物横丁', 'Aomono-yokocho', 3.5],
  ['01', '品川', 'Shinagawa', 2.2],
  ['20', '京急川崎', 'Keikyu Kawasaki', 3.8],
  ['29', '京急鶴見', 'Keikyu Tsurumi', 3.5],
  ['34', '神奈川新町', 'Kanagawa-shimmachi', 4.7],
  ['35', '京急東神奈川', 'Keikyu Higashi-kanagawa', 0.5],
  ['37', '横浜', 'Yokohama', 1.7],
], { [HA_BRANCH]: HA_FORK });
/** 平假名讀音，寫在站名牌上 */
export const HA_KANA: Record<string, string> = {
  '羽田空港第1・第2': 'はねだくうこうだいいち・だいに', '羽田空港第3': 'はねだくうこうだいさん', 天空橋: 'てんくうばし', 穴守稲荷: 'あなもりいなり', 大鳥居: 'おおとりい', 糀谷: 'こうじや',
  京急蒲田: 'けいきゅうかまた', 平和島: 'へいわじま', 青物横丁: 'あおものよこちょう', 品川: 'しながわ', 京急川崎: 'けいきゅうかわさき', 京急鶴見: 'けいきゅうつるみ', 神奈川新町: 'かながわしんまち', 京急東神奈川: 'けいきゅうひがしかながわ', 横浜: 'よこはま',
};
const JR: Link = { code: 'JR', name: 'JR 線', color: '#5C5C5C', ink: '#fff' }, KK = (name: string): Link => ({ code: 'KK', name, color: '#4FA8DC', ink: '#fff', ring: true });
const MONO: Link = { code: 'MO', name: '東京單軌電車', color: '#5C5C5C', ink: '#fff' }, SUB: Link = { code: '地下鐵', name: '横浜市營地下鐵藍線', color: '#5C5C5C', ink: '#fff' };
/** 站名 → 可轉乘的路線 */
export const HA_LINKS: Record<string, Link[]> = {
  '羽田空港第1・第2': [MONO], '羽田空港第3': [MONO], 天空橋: [MONO], 京急蒲田: [KK('京急本線')], 品川: [JR], 京急川崎: [KK('大師線'), JR], 京急東神奈川: [JR], 横浜: [JR, SUB],
};
/** 車站小知識：依維基百科與京急官網改寫，只寫確定的內容 */
export const HA_FACTS: Record<string, string> = {
  '羽田空港第1・第2': '全名是「羽田空港第1・第2ターミナル」，空港線的終點，也是空港線最多人的車站。',
  '羽田空港第3': '全名是「羽田空港第3ターミナル」，國際線多半在這座航廈。',
  天空橋: '可以轉乘東京單軌電車。',
  穴守稲荷: '站名來自附近的穴守稲荷神社。',
  京急蒲田: '横浜來的車要在這裡換方向，才能開進空港線。',
  神奈川新町: '旁邊就是京急的車庫。',
};
