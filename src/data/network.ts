/** 一個鐵路系統一張路網圖、一份進度。各系統的路線代號不重複 */
export type SystemId = 'taipei' | 'hankyu' | 'taoyuan' | 'keikyu' | 'bart' | 'london' | 'osaka';
/** 路網圖：自行繪製的示意座標，線條只走水平、垂直與 45 度，不照比例。
 * 站序與客流資料相同。支線接在主線後面，第一站用 parent 指回分岔的那一站。 */
/** 玩家在路線工坊做的路線：只給沙盒與題目用，沒有主線的進度與路網圖，不屬於任何系統 */
export type OwnId = `u-${string}`;
export type LineId = OwnId | 'R' | 'BL' | 'G' | 'O' | 'BR' | 'Y' | 'LG' | 'KB' | 'TZ' | 'KT' | 'KY' | 'A' | 'KK' | 'DS' | 'KS' | 'TB' | 'ML' | 'JO';
type Side = 'n' | 's' | 'e' | 'w' | 'ne' | 'se' | 'nw' | 'sw';
export interface NetStation { x: number; y: number; /** 站名放在哪一側 */ side: Side }
export interface NetLine {
  id: LineId;
  stations: NetStation[];
  names: string[];
  /** 只記支線的第一站：站的索引 → 分岔站的索引 */
  parent?: Record<number, number>;
  /** 區間 k（前一站到第 k+1 站）途中的轉折點 */
  bends: Record<number, [number, number][]>;
  /** 不放路線標的端點：車開進別條線，不是這條線真正的終點 */
  bare?: number[];
}
export const SIZE: Record<SystemId, { w: number; h: number }> = { taipei: { w: 1270, h: 1070 }, hankyu: { w: 1270, h: 1070 }, taoyuan: { w: 1270, h: 1070 }, keikyu: { w: 1270, h: 1090 }, bart: { w: 1270, h: 1070 }, london: { w: 1270, h: 1070 }, osaka: { w: 1270, h: 1070 } };
/** 還沒做好的路線也列出來，路網圖上畫成很淡的顏色 */
const OTHERS: Partial<Record<LineId, SystemId>> = { KB: 'hankyu', TZ: 'hankyu', KT: 'hankyu', KY: 'hankyu', A: 'taoyuan', KK: 'keikyu', DS: 'keikyu', KS: 'keikyu', TB: 'bart', ML: 'london', JO: 'osaka' };
export const systemOf = (id: LineId): SystemId => OTHERS[id] ?? 'taipei';
export const isOwn = (id: string): id is OwnId => id.startsWith('u-');

/** 站名裡的空格寫成底線。「x,y,站名位置」是車站；「@x,y」是到下一站之前的轉折；「>n」之後是從第 n 站分出去的支線 */
function net(id: LineId, names: string, at: string, bare?: number[]): NetLine {
  const l: NetLine = { id, stations: [], names: names.split(' ').map((n) => n.replace(/_/g, ' ')), bends: {}, ...(bare && { bare }) };
  for (const s of at.split(' ')) {
    const n = l.stations.length;
    if (s[0] === '>') { (l.parent ??= {})[n] = +s.slice(1); continue; }
    const [x, y, side] = s.replace('@', '').split(',');
    if (s[0] === '@') (l.bends[n - 1] ??= []).push([+x, +y]);
    else l.stations.push({ x: +x, y: +y, side: side as Side });
  }
  return l;
}

export const NETWORK: Record<LineId, NetLine> = {
  R: net('R', '廣慈/奉天宮 象山 台北101/世貿 信義安和 大安 大安森林公園 東門 中正紀念堂 台大醫院 台北車站 中山 雙連 民權西路 圓山 劍潭 士林 芝山 明德 石牌 唭哩岸 奇岩 北投 復興崗 忠義 關渡 竹圍 紅樹林 淡水 新北投',
    '928,660,se @898,690 886,690,s 834,690,n 782,690,s 730,690,ne 680,690,s 630,690,ne 530,690,ne 530,648,e 530,606,se 530,534,ne 530,496,e 530,458,se 530,420,e 530,382,e 530,344,e 530,306,e 530,268,e 530,230,e @530,218 507,195,ne 476,164,ne @468,156 434,156,s 386,156,s 338,156,s 290,156,s @278,156 253,131,ne 220,98,ne 187,65,ne >21 462,128,e'),
  BL: net('BL', '頂埔 永寧 土城 海山 亞東醫院 府中 板橋 新埔 江子翠 龍山寺 西門 台北車站 善導寺 忠孝新生 忠孝復興 忠孝敦化 國父紀念館 市政府 永春 後山埤 昆陽 南港 南港展覽館',
    '90,934,nw 122,902,nw 154,870,nw 186,838,nw 218,806,nw 250,774,nw @284,740 284,732,e 284,688,e @284,680 @318,646 348,646,s @420,646 428,638,nw 460,606,nw 530,606,se 580,606,n 630,606,ne 730,606,ne 782,606,s 834,606,n 886,606,s 938,606,n 990,606,s @1002,606 1040,568,se @1082,526 1099,526,s 1154,526,nw'),
  G: net('G', '松山 南京三民 台北小巨蛋 南京復興 松江南京 中山 北門 西門 小南門 中正紀念堂 古亭 台電大樓 公館 萬隆 景美 大坪林 七張 新店區公所 新店 小碧潭',
    '886,534,n 834,534,s 782,534,n 730,534,se 630,534,ne 530,534,ne @500,534 480,554,nw @460,574 460,606,nw 460,648,e @460,660 @490,690 530,690,ne 580,740,e 608,768,ne 636,796,ne 664,824,ne @674,834 674,858,e 674,896,sw 674,932,e 674,968,e 674,1004,e >16 642,964,w'),
  O: net('O', '南勢角 景安 永安市場 頂溪 古亭 東門 忠孝新生 松江南京 行天宮 中山國小 民權西路 大橋頭 台北橋 菜寮 三重 先嗇宮 頭前庄 新莊 輔大 丹鳳 迴龍 三重國小 三和國中 徐匯中學 三民高中 蘆洲',
    '490,946,e 490,896,se @490,830 496,824,se 536,784,se 580,740,e 630,690,ne 630,606,ne 630,534,ne 630,492,e @630,478 @610,458 590,458,n 530,458,se 480,458,s 434,458,s @414,458 386,486,se 347,525,se 308,564,se 270,602,se 236,636,nw @226,646 192,646,s 144,646,s 96,646,s >11 448,426,ne 416,394,ne 384,362,ne 352,330,ne 320,298,ne'),
  BR: net('BR', '動物園 木柵 萬芳社區 萬芳醫院 辛亥 麟光 六張犁 科技大樓 大安 忠孝復興 南京復興 中山國中 松山機場 大直 劍南路 西湖 港墘 文德 內湖 大湖公園 葫洲 東湖 南港軟體園區 南港展覽館',
    '970,886,s 920,886,s 866,886,s 806,886,s @796,886 @784,874 784,854,e 784,811,e @784,802 755,773,ne @730,748 730,736,e 730,690,ne 730,606,se 730,534,se 730,488,e @730,472 752,450,se @762,440 762,406,e @762,398 789,371,se @794,366 838,366,n 890,366,n 942,366,n 994,366,n 1046,366,n 1098,366,n @1110,366 1142,398,ne @1154,410 1154,460,e 1154,526,ne'),
  Y: net('Y', '大坪林 十四張 秀朗橋 景平 景安 中和 橋和 中原 板新 板橋 新埔民生 頭前庄 幸福 新北產業園區',
    '674,896,sw 628,896,n 582,896,n 536,896,n 490,896,se 420,896,se @360,896 350,886,sw 309,845,sw @270,806 270,796,e 270,732,w 270,688,w 270,602,se 270,558,w 270,514,w'),
  // 萬大線第一期，興建中。永和永平國小、連城錦和是改名後的站名
  LG: net('LG', '中正紀念堂 植物園 廈安 加蚋 永和永平國小 中和 連城錦和 中和高中 莒光',
    '530,690,ne 495,725,nw 460,760,nw 425,795,nw @420,800 420,846,w 420,896,se 388,928,se 356,960,se @346,970 310,970,s'),
  // 阪急：神戸在左、宝塚在左上、京都在右上、大阪梅田在下方，和官方全線圖的方向相同。三條線在梅田到十三之間並排
  KB: net('KB', '大阪梅田 中津 十三 神崎川 園田 塚口 武庫之荘 西宮北口 夙川 芦屋川 岡本 御影 六甲 王子公園 春日野道 神戸三宮',
    '744,980,w 744,920,w 744,860,w @744,844 690,790,sw 636,736,sw @620,720 560,720,n 490,720,s 420,720,n 356,720,s @340,720 310,750,nw 270,790,nw 230,830,nw 190,870,nw 150,910,nw 110,950,nw 70,990,nw'),
  TZ: net('TZ', '大阪梅田 中津 十三 三国 庄内 服部天神 曽根 岡町 豊中 蛍池 石橋阪大前 池田 川西能勢口 雲雀丘花屋敷 山本 中山観音 売布神社 清荒神 宝塚',
    '758,980,s 758,920,e 758,860,e 758,800,e 758,740,e 758,680,e 758,620,e 758,560,e 758,500,e 758,440,e 758,380,e @758,362 720,324,ne 680,284,ne @660,264 600,264,n 530,264,s 460,264,n 390,264,s 320,264,n 250,264,s'),
  KT: net('KT', '大阪梅田 十三 南方 崇禅寺 淡路 上新庄 相川 正雀 摂津市 南茨木 茨木市 総持寺 富田 高槻市 上牧 水無瀬 大山崎 西山天王山 長岡天神 西向日 東向日 洛西口 桂 西京極 西院 大宮 烏丸 京都河原町 下新庄 吹田 豊津 関大前 千里山 南千里 山田 北千里',
    '772,980,s 772,860,e @772,844 820,796,se 850,766,se 880,736,se 910,706,se 940,676,se 970,646,se 1000,616,se 1030,586,se 1060,556,se 1090,526,se 1120,496,se 1150,466,se @1162,454 1162,426,e 1162,398,e 1162,370,e 1162,342,e 1162,314,e 1162,286,e 1162,258,e 1162,230,e 1162,202,e 1162,174,e 1162,146,e 1162,118,e 1162,90,e 1162,62,e >4 880,694,w 880,658,w 880,622,w 880,586,w 880,550,w 880,514,w 880,478,w 880,442,w'),
  // 甲陽線：從夙川往上
  KY: net('KY', '夙川 苦楽園口 甲陽園', '356,708,ne 356,640,w 356,540,w', [0]),
  // 桃園機場捷運：台北在右上，中壢在左下
  A: net('A', '台北車站 三重 新北產業園區 新莊副都心 泰山 泰山貴和 體育大學 長庚醫院 林口 山鼻 坑口 機場第一航廈 機場第二航廈 機場旅館 大園 橫山 領航 高鐵桃園站 桃園體育園區 興南 環北 老街溪',
    '1140,130,n 1064,130,s 988,130,n 912,130,s 836,130,n 760,130,s @730,130 690,170,se 640,220,se 590,270,se 540,320,se 490,370,se 440,420,se 390,470,se 340,520,se @320,540 320,580,e 320,632,e 320,684,e 320,736,e 320,788,e 320,840,e @320,870 280,910,se 220,910,s'),
  // 京急本線：品川在右上，往下經過川崎、横浜，金沢文庫在左下；空港線從京急蒲田往右下，機場在右邊
  KK: net('KK', '品川 北品川 新馬場 青物横丁 鮫洲 立会川 大森海岸 平和島 大森町 梅屋敷 京急蒲田 雑色 六郷土手 京急川崎 八丁畷 鶴見市場 京急鶴見 花月総持寺 生麦 京急新子安 子安 神奈川新町 京急東神奈川 神奈川 横浜 戸部 日ノ出町 黄金町 南太田 井土ヶ谷 弘明寺 上大岡 屏風浦 杉田 京急富岡 能見台 金沢文庫 糀谷 大鳥居 穴守稲荷 天空橋 羽田空港第3 羽田空港第1・第2',
    '900,78,w 900,111,w 900,144,w 900,177,w 900,210,w 900,243,w 900,276,w 900,312,w 900,348,w 900,384,w 900,420,w @900,436 866,470,nw 832,504,nw 798,538,nw 764,572,nw 730,606,nw 696,640,se @676,660 642,660,n 588,660,n 534,660,n 484,660,n 430,660,n 330,660,n 266,660,n 200,660,n @170,660 @140,690 140,712,e 140,740,e 140,768,e 140,796,e 140,824,e 140,852,e 140,880,e 140,908,e 140,936,e 140,964,e 140,992,e 140,1020,e >10 @920,420 948,448,ne 976,476,ne 1004,504,ne @1020,520 1020,560,e 1020,604,e 1020,648,e'),
  // 大師線：從京急川崎往右下
  DS: net('DS', '京急川崎 港町 鈴木町 川崎大師 東門前 大師橋 小島新田',
    '808,548,s 850,590,ne 882,622,ne 914,654,ne 946,686,ne 978,718,ne 1010,750,ne', [0]),
  // 京急南段：從金沢文庫往右，堀ノ内往右上是浦賀
  KS: net('KS', '金沢文庫 金沢八景 追浜 京急田浦 安針塚 逸見 汐入 横須賀中央 県立大学 堀ノ内 新大津 北久里浜 京急久里浜 YRP野比 京急長沢 津久井浜 三浦海岸 三崎口 京急大津 馬堀海岸 浦賀',
    '140,1020,e @140,1030 @150,1040 200,1040,s 256,1040,s 312,1040,s 368,1040,s 424,1040,s 480,1040,s 540,1040,s 604,1040,s 664,1040,s 720,1040,s 776,1040,s 836,1040,s 896,1040,s 952,1040,s 1008,1040,s 1064,1040,s 1124,1040,s >9 @684,1020 @684,980 684,960,e 684,920,e 684,880,e', [0]),
  // 舊金山灣區捷運：舊金山在左下，過了海灣往右上、右下分開
  // 倫敦大都會線：市區在右下，往左上出城，往 Uxbridge 的支線往下
  ML: net('ML', "Aldgate Liverpool_Street Moorgate Barbican Farringdon King's_Cross Euston_Square Great_Portland_St Baker_Street Finchley_Road Wembley_Park Preston_Road Northwick_Park Harrow-on-the-Hill North_Harrow Pinner Northwood_Hills Northwood Moor_Park Rickmansworth Chorleywood Chalfont_&_Latimer Amersham Chesham Croxley Watford West_Harrow Rayners_Lane Eastcote Ruislip_Manor Ruislip Ickenham Hillingdon Uxbridge",
    '1180,860,s 1105,860,n 1030,860,s 955,860,n 880,860,s 805,860,n 730,860,s 655,860,n 580,860,s @550,860 510,820,ne 460,770,ne @440,750 440,690,e 440,630,e 440,570,e 440,515,e 440,460,e 440,405,e 440,350,e 440,295,w @440,275 385,220,sw 330,165,sw 275,110,sw @255,90 180,90,n >21 275,45,e >18 500,235,se 560,175,se >13 360,570,n @345,570 @320,595 320,635,w 320,687,w 320,739,w 320,791,w 320,843,w 320,895,w 320,947,w'),
  // 大阪環狀線：從天王寺剪開，第 0 站與第 19 站在同一處。阪和線往下、大和路線往右、桜島線往左
  JO: net('JO', '天王寺 寺田町 桃谷 鶴橋 玉造 森ノ宮 大阪城公園 京橋 桜ノ宮 天満 大阪 福島 野田 西九条 弁天町 大正 芦原橋 今宮 新今宮 天王寺 堺市 三国ヶ丘 鳳 和泉府中 日根野 和歌山 関西空港 久宝寺 王寺 奈良 ユニバーサルシティ 桜島',
    '620,640,n 676,640,n @700,640 740,600,se @780,560 780,540,e 780,480,e 780,420,e 780,360,e 780,300,e @780,260 740,220,ne @700,180 660,180,n 580,180,n 500,180,n @460,180 420,220,nw @380,260 380,305,e 380,400,w 380,490,w @380,560 400,580,sw 440,620,sw @460,640 530,640,n 620,640,n 620,710,e 620,760,e 620,810,e 620,860,e 620,910,e 620,980,e >24 @590,940 530,940,s >19 @670,690 700,690,s 800,690,s 900,690,s >13 300,305,n 200,305,n', [0]),
  TB: net('TB', 'Daly_City Balboa_Park Glen_Park 24th_St 16th_St Civic_Center Powell_St Montgomery_St Embarcadero West_Oakland 12th_St 19th_St MacArthur Rockridge Orinda Lafayette Walnut_Creek Pleasant_Hill Concord North_Concord Pittsburg/Bay_Point Ashby Downtown_Berkeley North_Berkeley El_Cerrito_Plaza El_Cerrito_del_Norte Richmond Lake_Merritt Fruitvale Coliseum San_Leandro Bay_Fair Castro_Valley West_Dublin Dublin/Pleasanton Hayward South_Hayward Union_City Fremont Warm_Springs Milpitas Berryessa',
    '110,820,e 110,760,e 110,700,e 110,640,e 110,580,e @110,550 150,510,se 190,470,se 230,430,se 270,390,se @290,370 365,370,n @425,370 455,340,nw 491,304,nw 527,268,nw @547,248 610,248,s 685,248,n 760,248,s 835,248,n 910,248,s 985,248,n 1060,248,s 1135,248,n >12 527,216,e 527,170,e 527,124,e @527,100 497,70,ne @483,56 420,56,n 320,56,s >9 405,410,ne 445,450,ne 485,490,ne 525,530,ne 565,570,sw @585,590 660,590,n 750,590,s 850,590,n >31 565,620,e 565,672,e 565,724,e 565,776,e 565,828,e 565,880,e 565,932,e'),
};

/** 前一站；支線的第一站是分岔站，起點是 -1 */
export const parentOf = (l: NetLine, i: number) => l.parent?.[i] ?? i - 1;

/** 區間 k 的折線，從前一站到第 k+1 站，包含兩端 */
export function sectionPath(l: NetLine, k: number): [number, number][] {
  const a = l.stations[parentOf(l, k + 1)], b = l.stations[k + 1];
  return [[a.x, a.y], ...(l.bends[k] ?? []), [b.x, b.y]];
}

/** 區間 k 走到 f（0 到 1，依長度）的位置；angle 是往站號遞增方向前進的角度，0 向右、90 向下 */
export function pointAt(l: NetLine, k: number, f: number): { x: number; y: number; angle: number } {
  const p = sectionPath(l, k), d = p.slice(1).map(([x, y], i) => Math.hypot(x - p[i][0], y - p[i][1]));
  let left = Math.min(1, Math.max(0, f)) * d.reduce((a, b) => a + b, 0), i = 0;
  while (i < d.length - 1 && left > d[i]) left -= d[i++];
  const [x, y] = p[i], [u, v] = p[i + 1], r = Math.min(1, left / d[i]);
  return { x: x + (u - x) * r, y: y + (v - y) * r, angle: Math.atan2(v - y, u - x) * 180 / Math.PI };
}

export interface Joint { x: number; y: number; ids: [LineId, number][] }
/** 轉乘站：不同路線相距約 14 以內的車站算同一處，座標取中點 */
export const JOINTS: Joint[] = (() => {
  const all = Object.values(NETWORK).flatMap((l) => l.stations.map((s, i) => ({ s, id: [l.id, i] as [LineId, number] })));
  const groups: (typeof all)[] = [];
  for (const a of all) {
    const g = groups.find((g) => systemOf(g[0].id[0]) === systemOf(a.id[0]) && g.some((b) => Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y) <= 14.2));
    if (g) g.push(a); else groups.push([a]);
  }
  const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
  return groups.filter((g) => g.length > 1).map((g) => ({ x: mid(g.map((a) => a.s.x)), y: mid(g.map((a) => a.s.y)), ids: g.map((a) => a.id) }));
})();
export const jointAt = (id: LineId, i: number) => JOINTS.find((j) => j.ids.some(([a, b]) => a === id && b === i));

/** 跨線橫渡線：兩條線都往站號遞增方向離開這一站，d 是從離車站多遠的地方接出去。弧線在兩條線的夾角裡，不壓到車站 */
export function linkPath([a, i]: [LineId, number], [b, j]: [LineId, number], d = 26): string {
  const out = (id: LineId, k: number) => { const p = sectionPath(NETWORK[id], k), len = p.slice(1).reduce((n, q, m) => n + Math.hypot(q[0] - p[m][0], q[1] - p[m][1]), 0); return pointAt(NETWORK[id], k, Math.min(0.9, d / len)); };
  const s = NETWORK[a].stations[i], t = NETWORK[b].stations[j], p = out(a, i), q = out(b, j), x = (s.x + t.x) / 2, y = (s.y + t.y) / 2, u = (p.x + q.x) / 2 - x, v = (p.y + q.y) / 2 - y, len = Math.hypot(u, v) || 1, n = (r: number) => +r.toFixed(2);
  return `M${n(p.x)} ${n(p.y)}Q${n(x + (u / len) * 14)} ${n(y + (v / len) * 14)} ${n(q.x)} ${n(q.y)}`;
}

export const LABEL = 13;
/** 站名的文字起點、對齊與佔用的範圍（約略：全形字 13，其他 7.5） */
export function labelAt(id: LineId, i: number) {
  const { x, y, side } = NETWORK[id].stations[i], j = jointAt(id, i) ? 3 : 0;
  const w = [...NETWORK[id].names[i]].reduce((a, c) => a + (c > '\u2e80' ? LABEL : 7.5), 0), h = LABEL + 1;
  const dx = side.includes('e') ? 1 : side.includes('w') ? -1 : 0, dy = side.includes('n') ? -1 : side.includes('s') ? 1 : 0;
  const tx = x + dx * (dy ? 8 + j : j ? 16 : 11), cy = y + dy * (dx ? (j ? 14 : 9) : tagsOf(id).some((t) => t.i === i) ? 21 : 16 + j); // 端點旁邊有路線標牌，站名離遠一點
  const left = dx > 0 ? tx : dx < 0 ? tx - w : tx - w / 2;
  return { x: tx, y: cy + 4.7, anchor: dx > 0 ? 'start' as const : dx < 0 ? 'end' as const : 'middle' as const, box: { x: left, y: cy - h / 2, w, h } };
}

/** 路線代號牌的邊長，以及它在端點外側的位置。支線只有一站時不放；端點有三條線交會時也不放 */
export const TAG = 24;
/** 圓形的路線標附上線名：車站在圓圈正下方時寫在上面，其他寫在下面，才不會壓到站名。線名佔【SHORT】高 */
export const SHORT = 14;
export const nameOver = (id: LineId, t: { y: number; i: number }) => t.y < NETWORK[id].stations[t.i].y - TAG;
export function tagsOf(id: LineId, d = 32): { x: number; y: number; i: number }[] {
  const l = NETWORK[id], n = l.stations.length, starts = Object.keys(l.parent ?? {}).map(Number);
  const ends = [0, ...[...starts, n].filter((e) => !starts.includes(e - 1)).map((e) => e - 1)];
  return ends.filter((i) => !l.bare?.includes(i) && (jointAt(id, i)?.ids.length ?? 1) < 3).map((i) => {
    const a = i ? pointAt(l, i - 1, 1).angle : pointAt(l, 0, 0).angle + 180, r = a * Math.PI / 180;
    return { i, x: l.stations[i].x + Math.cos(r) * d, y: l.stations[i].y + Math.sin(r) * d };
  });
}
