import { JOINTS_EVENTS } from './joint.ts';
import { JUNCTIONS } from './junctions.ts';
import type { LineId } from './line.ts';
import { LINES, ORDER } from './lines/index.ts';
import { systemOf, type SystemId } from './network.ts';
import { MONTH } from './realFlow.ts';
import { SYNCS } from './sync.ts';
import { SYSTEM_IDS, SYSTEMS } from './systems.ts';

/** 首頁的「聲明與資料來源」。遊戲裡其他地方不再重複寫，新的聲明都加在這裡。新增資料、字型或套件時要一起改；臺北捷運與桃園捷運的「顯名聲明」照政府資料開放授權條款的附件書寫，少了視為沒有取得授權 */
export interface Credit { name: string; /** 用在哪裡 */ use: string; /** 規定要寫的原文 */ notice?: string; links: [label: string, href: string][] }
export const CREDITS: { title: string; items: Credit[] }[] = [
  { title: '客流', items: [
    { name: '臺北捷運的客流', use: `除了萬大線，臺北各線的客流都取自這份資料。本遊戲計算 ${MONTH}的平日平均，並依真實客流微調；在哪一站轉乘是推估的。`,
      notice: `臺北大眾捷運股份有限公司 [${MONTH.slice(0, 4)}] [臺北捷運每日分時各站 OD 流量統計資料，${MONTH}]。此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。`,
      links: [['資料集', 'https://data.gov.tw/dataset/128506'], ['政府資料開放授權條款', 'https://data.gov.tw/license']] },
    { name: '萬大線的客流', use: '還沒通車，客流是推估的：依官方預估的每日運量 24.7 萬人次，以及規劃報告的各站比例。', links: [] },
    { name: '桃園機場捷運的客流', use: '每小時從哪一站搭到哪一站是推估的：依各站一天的平均人數，由本遊戲計算。機場旅客的比例與來處是假設值。',
      notice: '桃園大眾捷運股份有限公司 [2026] [桃園大眾捷運各場站運量每月統計表，115 年 11 月]。此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。',
      links: [['資料集', 'https://data.gov.tw/dataset/164957'], ['政府資料開放授權條款', 'https://data.gov.tw/license']] },
    { name: '阪急三條線的客流', use: '推估值，不是真實的每小時客流。依阪急電鐵公布的 2025 年各站平日人數，以及國土交通省公布的早上最擠一小時人數（神崎川到十三 35,800 人、三国到十三 29,800 人、上新庄到淡路 25,600 人），由本遊戲計算。',
      notice: '出典：「都市鉄道の混雑率調査結果（令和７年度実績）」（国土交通省），本遊戲已編輯加工。', links: [['混雜率調查', 'https://www.mlit.go.jp/report/press/content/002015142.pdf'], ['公共資料利用規約', 'https://www.digital.go.jp/resources/open_data/public_data_license_v1.0']] },
    { name: '阪急甲陽線的客流', use: '推估值，不是真實的每小時客流。依日文維基百科所列的苦楽園口與甲陽園 2025 年一天平均人數，由本遊戲計算。早上最擠的一小時有多少人、多少人換神戸線，都是假設值。', links: [['日文維基百科：阪急甲陽線', 'https://ja.wikipedia.org/wiki/%E9%98%AA%E6%80%A5%E7%94%B2%E9%99%BD%E7%B7%9A']] },
    { name: '京急本線的客流', use: '推估值，不是真實的每小時客流。依維基百科所列的 2024 年度各站一天平均人數，以及早上最擠的一小時戸部到横浜 31,317 人，由本遊戲計算。轉乘的比例是假設值。', links: [['日文維基百科：京急本線', 'https://ja.wikipedia.org/wiki/%E4%BA%AC%E6%80%A5%E6%9C%AC%E7%B7%9A']] },
    { name: '京急南段的客流', use: '推估值，不是真實的每小時客流。依維基百科所列的各站一天平均人數，由本遊戲計算。早上最擠的一小時 18,000 人、轉乘的比例都是假設值。', links: [['日文維基百科：京急本線', 'https://ja.wikipedia.org/wiki/%E4%BA%AC%E6%80%A5%E6%9C%AC%E7%B7%9A'], ['日文維基百科：京急久里浜線', 'https://ja.wikipedia.org/wiki/%E4%BA%AC%E6%80%A5%E4%B9%85%E9%87%8C%E6%B5%9C%E7%B7%9A']] },
    { name: '京急空港線與大師線的客流', use: '推估值，不是真實的每小時客流。依京急公布的 2025 年度各站一天平均上下車人數，由本遊戲計算。早上最擠的一小時有多少人、本線與空港線之間各有多少人，都是假設值。', links: [['京急電鐵：各站上下車人數', 'https://www.keikyu.co.jp/ride/kakueki/']] },
    { name: '舊金山灣區捷運的客流', use: '推估值，不是真實的每小時客流。依英文維基百科所列的各站一天平均人數（2026 年 8 月），以及同站引用的 2016 年報告：尖峰一小時有 28,000 多人通過海底隧道，由本遊戲計算。站距由車站座標推算。沒有使用灣區捷運公司的資料檔。', links: [['英文維基百科：車站列表', 'https://en.wikipedia.org/wiki/List_of_Bay_Area_Rapid_Transit_stations'], ['英文維基百科：海底隧道', 'https://en.wikipedia.org/wiki/Transbay_Tube']] },
    { name: '倫敦大都會線的客流', use: '推估值，不是真實的每小時客流。依英文維基百科所列的各站 2024 年進出站人數，由本遊戲計算；市區各站取多少人、尖峰一小時多少人進城是假設值。站距由車站座標推算。沒有使用倫敦交通局的資料檔。', links: [['英文維基百科：車站列表', 'https://en.wikipedia.org/wiki/List_of_London_Underground_stations'], ['英文維基百科：大都會線', 'https://en.wikipedia.org/wiki/Metropolitan_line']] },
    { name: '大阪環狀線的客流', use: '推估值，不是真實的每小時客流。依 JR 西日本公布的 2025 年度各站一天平均上車人數、日文維基百科所列的其餘各站 2024 年度人數，以及早上最擠一段一小時的 22,323 人，由本遊戲計算；大阪站的分攤與旅行距離是假設值。', links: [['JR 西日本：車站（データで見る JR 西日本 2026）', 'https://www.westjr.co.jp/company/info/issue/data/pdf/data2026_11.pdf'], ['日文維基百科：大阪環状線', 'https://ja.wikipedia.org/wiki/大阪環状線']] },
  ] },
  { title: '車站', items: [
    { name: '站名、里程與車站小知識', use: '依維基百科整理並改寫，阪急另外參考官方網站。', links: [['中文維基百科', 'https://zh.wikipedia.org/'], ['日文維基百科', 'https://ja.wikipedia.org/'], ['英文維基百科', 'https://en.wikipedia.org/'], ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hant']] },
    { name: '軌道長度', use: '用來核對臺北各站之間的距離。', notice: '© OpenStreetMap 貢獻者', links: [['OpenStreetMap 著作權', 'https://www.openstreetmap.org/copyright']] },
  ] },
  { title: '程式與字型', items: [
    { name: '遊戲程式', use: '原始碼以 MIT 授權公開。授權只包含程式、文字與自行繪製的圖，不包含上面的資料、字型，以及各公司的名稱與商標。', links: [['原始碼', 'https://github.com/mochirice531/Bypass']] },
    { name: 'Noto Sans TC、Noto Sans JP', use: '畫面字型，SIL Open Font License 1.1。', links: [] },
    { name: 'React', use: '畫面套件，MIT 授權。', links: [['字型與套件的授權全文', './licenses.txt']] },
  ] },
];
/** 不是授權，但一定要讓人看到 */
export const DISCLAIMER = '這不是臺北捷運、新北捷運、桃園捷運、阪急電鐵、京急電鐵、舊金山灣區捷運（BART）、倫敦交通局（TfL）、JR 西日本或任何鐵路公司的官方作品，也沒有得到它們的贊助或認可。公司名稱、路線名稱與商標屬於各公司，這裡只用來說明是哪一條路線。軌道設備的位置、費用與疏運人數是遊戲的設計，路網圖是自行繪製的示意圖。';
/** 每個系統都一樣的地方 */
export const COMMON = '軌道設備的位置是示意。各站的轉乘人數，以及對準轉乘時別條線幾點到站，都是推估的。疏運的人數與時間是假設值。';
export interface Apart { system: SystemId; name: string; lang?: string; items: { of: string; text: string }[] }
/** 和現實不同的地方，照系統列出。說法相同的路線合成一項 */
export function apart(): Apart[] {
  return SYSTEM_IDS.map((system) => {
    const items: Apart['items'] = [], put = (of: string, text: string) => { const old = items.find((x) => x.text === text); if (old) old.of += `、${of}`; else items.push({ of, text }); };
    const here = (l: readonly LineId[]) => systemOf(l[0]) === system;
    for (const id of ORDER[system]) { const d = LINES[id]; if (d) put(d.line.name, d.fiction ?? '現實中沒有快車。'); }
    for (const j of JUNCTIONS) if (here(j.lines)) put(`${j.name}的直通車`, j.source);
    for (const t of SYNCS) if (here(t.lines)) put(`${t.station}的${t.name}`, t.source);
    for (const e of JOINTS_EVENTS) if (here(e.lines)) put(`城市事件「${e.name}」`, e.source);
    return { system, name: SYSTEMS[system].name, lang: SYSTEMS[system].theme.lang, items };
  });
}
