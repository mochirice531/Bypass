import { describe, expect, it } from 'vitest';
import { JUNCTIONS } from '../src/data/junctions.ts';
import { JOINTS, NETWORK, SIZE as SIZES, jointAt, labelAt, linkPath, nameOver, parentOf, pointAt, sectionPath, systemOf, tagsOf, SHORT, TAG, type LineId, type SystemId } from '../src/data/network.ts';

// 站名與客流資料相同；「大橋頭站」與分辨兩座板橋的前綴不算
const NAMES: Record<LineId, string> = {
  R: '廣慈/奉天宮 象山 台北101/世貿 信義安和 大安 大安森林公園 東門 中正紀念堂 台大醫院 台北車站 中山 雙連 民權西路 圓山 劍潭 士林 芝山 明德 石牌 唭哩岸 奇岩 北投 復興崗 忠義 關渡 竹圍 紅樹林 淡水 新北投',
  BL: '頂埔 永寧 土城 海山 亞東醫院 府中 板橋 新埔 江子翠 龍山寺 西門 台北車站 善導寺 忠孝新生 忠孝復興 忠孝敦化 國父紀念館 市政府 永春 後山埤 昆陽 南港 南港展覽館',
  G: '松山 南京三民 台北小巨蛋 南京復興 松江南京 中山 北門 西門 小南門 中正紀念堂 古亭 台電大樓 公館 萬隆 景美 大坪林 七張 新店區公所 新店 小碧潭',
  O: '南勢角 景安 永安市場 頂溪 古亭 東門 忠孝新生 松江南京 行天宮 中山國小 民權西路 大橋頭 台北橋 菜寮 三重 先嗇宮 頭前庄 新莊 輔大 丹鳳 迴龍 三重國小 三和國中 徐匯中學 三民高中 蘆洲',
  BR: '動物園 木柵 萬芳社區 萬芳醫院 辛亥 麟光 六張犁 科技大樓 大安 忠孝復興 南京復興 中山國中 松山機場 大直 劍南路 西湖 港墘 文德 內湖 大湖公園 葫洲 東湖 南港軟體園區 南港展覽館',
  Y: '大坪林 十四張 秀朗橋 景平 景安 中和 橋和 中原 板新 板橋 新埔民生 頭前庄 幸福 新北產業園區',
  LG: '中正紀念堂 植物園 廈安 加蚋 永和永平國小 中和 連城錦和 中和高中 莒光',
  KB: '大阪梅田 中津 十三 神崎川 園田 塚口 武庫之荘 西宮北口 夙川 芦屋川 岡本 御影 六甲 王子公園 春日野道 神戸三宮',
  TZ: '大阪梅田 中津 十三 三国 庄内 服部天神 曽根 岡町 豊中 蛍池 石橋阪大前 池田 川西能勢口 雲雀丘花屋敷 山本 中山観音 売布神社 清荒神 宝塚',
  A: '台北車站 三重 新北產業園區 新莊副都心 泰山 泰山貴和 體育大學 長庚醫院 林口 山鼻 坑口 機場第一航廈 機場第二航廈 機場旅館 大園 橫山 領航 高鐵桃園站 桃園體育園區 興南 環北 老街溪',
  KK: '品川 北品川 新馬場 青物横丁 鮫洲 立会川 大森海岸 平和島 大森町 梅屋敷 京急蒲田 雑色 六郷土手 京急川崎 八丁畷 鶴見市場 京急鶴見 花月総持寺 生麦 京急新子安 子安 神奈川新町 京急東神奈川 神奈川 横浜 戸部 日ノ出町 黄金町 南太田 井土ヶ谷 弘明寺 上大岡 屏風浦 杉田 京急富岡 能見台 金沢文庫',
  HA: '羽田空港第1・第2 羽田空港第3 天空橋 穴守稲荷 大鳥居 糀谷 京急蒲田 平和島 青物横丁 品川 京急川崎 京急鶴見 神奈川新町 京急東神奈川 横浜',
  DS: '京急川崎 港町 鈴木町 川崎大師 東門前 大師橋 小島新田',
  KT: '大阪梅田 十三 南方 崇禅寺 淡路 上新庄 相川 正雀 摂津市 南茨木 茨木市 総持寺 富田 高槻市 上牧 水無瀬 大山崎 西山天王山 長岡天神 西向日 東向日 洛西口 桂 西京極 西院 大宮 烏丸 京都河原町 下新庄 吹田 豊津 関大前 千里山 南千里 山田 北千里',
  // 站名裡的空格寫成底線
  ML: "Aldgate Liverpool_Street Moorgate Barbican Farringdon King's_Cross Euston_Square Great_Portland_St Baker_Street Finchley_Road Wembley_Park Preston_Road Northwick_Park Harrow-on-the-Hill North_Harrow Pinner Northwood_Hills Northwood Moor_Park Rickmansworth Chorleywood Chalfont_&_Latimer Amersham Chesham Croxley Watford West_Harrow Rayners_Lane Eastcote Ruislip_Manor Ruislip Ickenham Hillingdon Uxbridge",
  JO: '天王寺 寺田町 桃谷 鶴橋 玉造 森ノ宮 大阪城公園 京橋 桜ノ宮 天満 大阪 福島 野田 西九条 弁天町 大正 芦原橋 今宮 新今宮 天王寺 堺市 三国ヶ丘 鳳 和泉府中 日根野 和歌山 関西空港 久宝寺 王寺 奈良 ユニバーサルシティ 桜島',
  TB: 'Daly_City Balboa_Park Glen_Park 24th_St 16th_St Civic_Center Powell_St Montgomery_St Embarcadero West_Oakland 12th_St 19th_St MacArthur Rockridge Orinda Lafayette Walnut_Creek Pleasant_Hill Concord North_Concord Pittsburg/Bay_Point Ashby Downtown_Berkeley North_Berkeley El_Cerrito_Plaza El_Cerrito_del_Norte Richmond Lake_Merritt Fruitvale Coliseum San_Leandro Bay_Fair Castro_Valley West_Dublin Dublin/Pleasanton Hayward South_Hayward Union_City Fremont Warm_Springs Milpitas Berryessa',
};
const COUNT: Record<LineId, number> = { R: 29, BL: 23, G: 20, O: 26, BR: 24, Y: 14, LG: 9, KB: 16, TZ: 19, KT: 36, A: 22, KK: 37, HA: 15, DS: 7, TB: 42, ML: 34, JO: 32 };
type P = [number, number];
/** 點到線段的距離 */
const away = ([x, y]: P, a: P, b: P) => { const u = b[0] - a[0], v = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * u + (y - a[1]) * v) / (u * u + v * v))); return Math.hypot(a[0] + t * u - x, a[1] + t * v - y); };
for (const sys of ['taipei', 'hankyu', 'taoyuan', 'keikyu', 'bart', 'london', 'osaka'] as SystemId[]) {
const ids = (Object.keys(NETWORK) as LineId[]).filter((id) => systemOf(id) === sys), SIZE = SIZES[sys], /** 並排的路線之間 */ APART = sys === 'hankyu' || sys === 'keikyu' ? 14 : 16;
const pieces = ids.flatMap((id) => NETWORK[id].stations.slice(1).flatMap((_, k) => { const p = sectionPath(NETWORK[id], k); return p.slice(1).map((b, i) => ({ id, k, a: p[i], b })); }));
const turn = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

describe(`路網圖 ${sys}`, () => {
  it('站數、站名與分岔', () => {
    for (const id of ids) { expect(NETWORK[id].names).toEqual(NAMES[id].split(' ').map((n) => n.replace(/_/g, ' '))); expect(NETWORK[id].stations).toHaveLength(COUNT[id]); expect(NETWORK[id].id).toBe(id); }
    expect(ids.map((id) => [id, NETWORK[id].parent]).filter(([, p]) => p)).toEqual(sys === 'taipei' ? [['R', { 28: 21 }], ['G', { 19: 16 }], ['O', { 21: 11 }]] : sys === 'hankyu' ? [['KT', { 28: 4 }]] : sys === 'keikyu' ? [['HA', { 10: 6 }]] : sys === 'bart' ? [['TB', { 21: 12, 27: 9, 35: 31 }]] : sys === 'london' ? [['ML', { 23: 21, 24: 18, 26: 13 }]] : sys === 'osaka' ? [['JO', { 26: 24, 27: 19, 30: 13 }]] : []);
    if (sys === 'taipei') { expect(parentOf(NETWORK.O, 21)).toBe(11); expect(parentOf(NETWORK.O, 22)).toBe(21); }
  });
  it('線條只走水平、垂直與 45 度，沒有急轉彎', () => {
    for (const { id, k, a, b } of pieces) { const u = Math.abs(a[0] - b[0]), v = Math.abs(a[1] - b[1]); expect(u + v, `${id} ${k}`).toBeGreaterThan(0); expect(u === 0 || v === 0 || u === v, `${id} ${k} ${a} ${b}`).toBe(true); }
    for (const id of ids) NETWORK[id].stations.slice(1).forEach((_, k) => { const p = sectionPath(NETWORK[id], k), q = [...p]; if (parentOf(NETWORK[id], k + 1) > 0) { const e = sectionPath(NETWORK[id], parentOf(NETWORK[id], k + 1) - 1); q.unshift(e[e.length - 2]); }
      for (let i = 2; i < q.length; i++) { const dot = (q[i - 1][0] - q[i - 2][0]) * (q[i][0] - q[i - 1][0]) + (q[i - 1][1] - q[i - 2][1]) * (q[i][1] - q[i - 1][1]); if (k + 1 !== 28 || id !== 'R') expect(dot, `${id} ${k}`).toBeGreaterThanOrEqual(0); } });
  });
  it('站距在 26 到 105 之間（京都線不停中津，梅田到十三較長；空港線在本線上只列出會停的站），都在畫布內', () => {
    for (const id of ids) NETWORK[id].stations.forEach((s, i) => {
      if (i) { const p = sectionPath(NETWORK[id], i - 1), d = p.slice(1).reduce((n, b, j) => n + Math.hypot(b[0] - p[j][0], b[1] - p[j][1]), 0); expect(d, `${id} ${i}`).toBeGreaterThanOrEqual(26); expect(d, `${id} ${i}`).toBeLessThanOrEqual(sys === 'hankyu' ? 120 : id === 'HA' ? 360 : 105); }
      expect(s.x).toBeGreaterThan(30); expect(s.x).toBeLessThan(SIZE.w - 30); expect(s.y).toBeGreaterThan(30); expect(s.y).toBeLessThan(SIZE.h - 30);
    });
  });
  it('不同車站至少相距 26，除非是同一個轉乘站', () => {
    const all = ids.flatMap((id) => NETWORK[id].stations.map((s, i) => ({ id, i, s })));
    all.forEach((a, m) => all.slice(m + 1).forEach((b) => { const j = jointAt(a.id, a.i); if (j && j === jointAt(b.id, b.i)) return; expect(Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y), `${a.id}${a.i} ${b.id}${b.i}`).toBeGreaterThanOrEqual(26); }));
  });
  it('轉乘站', () => {
    const at = JOINTS.filter((j) => systemOf(j.ids[0][0]) === sys).map((j) => [...new Set(j.ids.map(([id, i]) => NETWORK[id].names[i]))].join('、') + ' ' + j.ids.map(([id]) => id).sort().join());
    expect(at.sort()).toEqual((sys === 'taoyuan' || sys === 'bart' || sys === 'london' ? [] : /* 環從天王寺剪開，兩個編號在同一處 */ sys === 'osaka' ? ['天王寺 JO,JO'] : sys === 'keikyu' ? ['京急川崎 DS,HA,KK', '京急東神奈川 HA,KK', '京急蒲田 HA,KK', '京急鶴見 HA,KK', '品川 HA,KK', '平和島 HA,KK', '横浜 HA,KK', '神奈川新町 HA,KK', '青物横丁 HA,KK'] : sys === 'hankyu' ? ['大阪梅田 KB,KT,TZ', '中津 KB,TZ', '十三 KB,KT,TZ'] : ['中和 LG,Y', '中山 G,R', '中正紀念堂 G,LG,R', '古亭 G,O', '台北車站 BL,R', '南京復興 BR,G', '南港展覽館 BL,BR', '大安 BR,R', '大坪林 G,Y', '忠孝復興 BL,BR', '忠孝新生 BL,O', '新埔、新埔民生 BL,Y', '景安 O,Y', '東門 O,R', '松江南京 G,O', '板橋 BL,Y', '民權西路 O,R', '西門 BL,G', '頭前庄 O,Y']).sort());
  });
  it('不同路線不重疊；交會處不壓到別條線的車站，也不壓到自己', () => {
    pieces.forEach((p, m) => pieces.slice(m + 1).forEach((q) => {
      const same = turn(p.a, p.b, q.a) === 0 && turn(p.a, p.b, q.b) === 0;
      if (same) { const ax = p.a[0] !== p.b[0] ? 0 : 1, s = [p.a[ax], p.b[ax]].sort((x, y) => x - y), t = [q.a[ax], q.b[ax]].sort((x, y) => x - y); expect(Math.min(s[1], t[1]) - Math.max(s[0], t[0]), `${p.id}${p.k} ${q.id}${q.k}`).toBeLessThanOrEqual(0); }
      if (p.id === q.id && turn(p.a, p.b, q.a) * turn(p.a, p.b, q.b) < 0) expect(turn(q.a, q.b, p.a) * turn(q.a, q.b, p.b), `${p.id}${p.k} ${q.k}`).toBeGreaterThanOrEqual(0);
    }));
    for (const id of ids) NETWORK[id].stations.forEach((s, i) => { const j = jointAt(id, i); for (const p of pieces) if (p.id !== id && !j?.ids.some(([o]) => o === p.id)) expect(away([s.x, s.y], p.a, p.b), `${id}${i} ${p.id}${p.k}`).toBeGreaterThanOrEqual(APART); });
  });
  it('站名不重疊，也不壓到車站、路線與代號牌', () => {
    const labels = ids.flatMap((id) => NETWORK[id].names.map((name, i) => ({ id, i, name, ...labelAt(id, i).box }))).filter((a, m, l) => !l.slice(0, m).some((b) => b.name === a.name && jointAt(a.id, a.i) && jointAt(a.id, a.i) === jointAt(b.id, b.i)));
    const tags = ids.flatMap((id) => tagsOf(id).map((t) => ({ id, i: -1 - t.i, name: '牌', x: t.x - TAG / 2, y: t.y - TAG / 2 - (systemOf(id) === 'hankyu' && nameOver(id, t) ? SHORT : 0), w: TAG, h: TAG + (systemOf(id) === 'hankyu' ? SHORT : 0) })));
    const bad: string[] = [];
    labels.forEach((a, m) => {
      const n = `${a.id} ${a.name}`;
      if (a.x < 4 || a.y < 4 || a.x + a.w > SIZE.w - 4 || a.y + a.h > SIZE.h - 4) bad.push(`${n} 超出畫布`);
      for (const b of [...labels.slice(m + 1), ...tags]) if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad.push(`${n} × ${b.id} ${b.name}`);
      for (const id of ids) NETWORK[id].stations.forEach((s, i) => { if (Math.hypot(Math.max(a.x - s.x, 0, s.x - a.x - a.w), Math.max(a.y - s.y, 0, s.y - a.y - a.h)) < 5) bad.push(`${n} × ${id}${i} 車站`); });
      // 沿著路線取樣，字框要離開線條
      for (const p of pieces) { const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]); for (let d = 0; d <= len; d += 2) { const x = p.a[0] + (p.b[0] - p.a[0]) * d / len, y = p.a[1] + (p.b[1] - p.a[1]) * d / len; if (Math.hypot(Math.max(a.x - x, 0, x - a.x - a.w), Math.max(a.y - y, 0, y - a.y - a.h)) < 5.5) { bad.push(`${n} × ${p.id}${p.k} 路線`); break; } } }
    });
    for (const t of tags) if (t.x < 4 || t.y < 4 || t.x + TAG > SIZE.w - 4 || t.y + t.h > SIZE.h - 4) bad.push(`${t.id} 牌超出畫布`);
    tags.forEach((a, m) => tags.slice(m + 1).forEach((b) => { if (Math.abs(a.x - b.x) < TAG && Math.abs(a.y - b.y) < TAG) bad.push(`${a.id} 牌 × ${b.id} 牌`); }));
    expect([...new Set(bad)]).toEqual([]);
  });
  it('pointAt 連續、等速，兩端就是車站', () => {
    for (const id of ids) { const l = NETWORK[id]; l.stations.slice(1).forEach((s, k) => {
      const a = l.stations[parentOf(l, k + 1)], p = sectionPath(l, k), len = p.slice(1).reduce((n, b, i) => n + Math.hypot(b[0] - p[i][0], b[1] - p[i][1]), 0), N = 200;
      expect(pointAt(l, k, 0)).toMatchObject({ x: a.x, y: a.y }); expect(pointAt(l, k, 1).x).toBeCloseTo(s.x, 6); expect(pointAt(l, k, 1).y).toBeCloseTo(s.y, 6);
      let sum = 0;
      for (let i = 1; i <= N; i++) { const u = pointAt(l, k, (i - 1) / N), v = pointAt(l, k, i / N), d = Math.hypot(v.x - u.x, v.y - u.y); sum += d; expect(d).toBeLessThanOrEqual(len / N + 1e-6); expect(Math.abs(v.angle % 45)).toBeLessThan(1e-9); }
      expect(sum).toBeGreaterThan(len * .99);
    }); }
  });
});
}
it('跨線橫渡線：站號對得上同一個轉乘站，弧線從兩條線接出去，不壓到車站', () => {
  for (const { name, lines: [a, b], at: [i, j] } of JUNCTIONS) {
    expect([NETWORK[a].names[i], NETWORK[b].names[j]]).toEqual([name, name]);
    expect(jointAt(a, i)).toBe(jointAt(b, j));
    const [x0, y0, cx, cy, x1, y1] = linkPath([a, i], [b, j]).match(/-?[\d.]+/g)!.map(Number), s = NETWORK[a].stations[i];
    expect(away([x0, y0], [s.x, s.y], [NETWORK[a].stations[i + 1].x, NETWORK[a].stations[i + 1].y])).toBeLessThan(0.1);
    expect(away([x1, y1], [s.x, s.y], [NETWORK[b].stations[j + 1].x, NETWORK[b].stations[j + 1].y])).toBeLessThan(0.1);
    for (let t = 0; t <= 1; t += 0.05) { const u = 1 - t, x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1; expect(Math.hypot(x - s.x, y - s.y)).toBeGreaterThan(9); }
  }
});
