import { nearOf, wavesOf, type Closing, type Crowd } from './closing.ts';
import type { SurgeEvent, Wave } from './events.ts';
import type { LineId } from './line.ts';

/**
 * 城市事件：兩條線同時散場，預備車合在一起，開始前先分好。兩邊的旅客互不影響，所以每一邊就是一件普通的疏運。
 * 人數調整後要重跑 tests/joint*.test.ts：不同的平常班表，最好的分法必須不同，否則這件事件不成立。
 */
export interface JointEvent {
  id: string; name: string;
  lines: [LineId, LineId];
  hour: number;
  story: string; tip: string;
  /** 人數從哪裡來 */ source: string;
  /** 每一邊的人潮。預備車要幾組、用幾組算幾顆星，由這件事件一起決定 */ sides: Partial<Record<LineId, SurgeEvent>>;
  /** 車能拆能接的時候，分車用「節」計算：size 是最小的一段幾節，cost 是兩邊的一組預備車各要幾段。沒有寫就是一組算一份 */ split?: { size: number; cost: [number, number] };
  per: number; // 【幾組抽一組】其他車站也有人潮，兩條線平常省下的車合起來，每幾組只能抽一組來支援散場
  best: number; // 兩條線合計出動幾組以內是 3 顆星
  good: number; // 出動幾組以內是 2 顆星
}

const M = 60;
/** 幾站同時湧入的一波：share 是 [站, 佔幾成, 晚幾分鐘] */
const wave = (people: number, [from, peak, to]: [number, number, number], share: [number, number, number][]): Wave[] =>
  share.map(([i, part, late]) => ({ i, people: Math.round(people * part), from: (from + late) * M, peak: (peak + late) * M, to: (to + late) * M }));
/** 兩邊共用的規則。best 與 good 看的是兩條線的合計，放在各邊只給自動快轉與提示參考 */
const RULE = { hour: 0, end: 70 * M, limit: 5000, grace: 240, dwell: 75, background: 1, perDot: 100, best: 2, good: 3 };
const R_SHARE: [number, number, number][] = [[2, 0.52, 0], [1, 0.27, 0], [3, 0.21, 1]], BL_SHARE: [number, number, number][] = [[17, 0.53, 0], [16, 0.33, 1], [18, 0.14, 0]];

/** 跨年：台北101/世貿站關閉，人走到前後兩站，也有人多走幾分鐘去搭板南線 */
const SHUT_101: Closing = { line: 'R', i: 2, name: '台北101/世貿站', to: [['R', 1, 0.4, 4], ['R', 3, 0.4, 5], ['BL', 17, 0.2, 9]] };
const NEW_YEAR: Crowd[] = [
  { line: 'R', people: 18000, time: [3, 11, 24], share: R_SHARE }, { line: 'R', people: 13950, time: [32, 41, 54], share: R_SHARE },
  { line: 'BL', people: 15300, time: [8, 17, 29], share: BL_SHARE }, { line: 'BL', people: 30200, time: [33, 46, 60], share: BL_SHARE },
];
const shut101 = { name: SHUT_101.name, moves: '看煙火的人改走到象山與信義安和，也有人走到市政府站搭板南線' };

export const JOINTS_EVENTS: JointEvent[] = [
  {
    id: 'new-year-city', name: '跨年散場', lines: ['R', 'BL'], hour: 0,
    story: '台北101的煙火一結束，看煙火的人先走。台北101/世貿站太擠，暫時關閉，人分散到附近的車站。市民廣場的晚會晚一點散場，更多人走向板南線。',
    tip: '看每一邊會超過上限幾分鐘。板南線的車比較遠，同樣的分鐘數要多分一倍的車。',
    source: '人數依 2025 年跨年夜的真實運量改編，先後兩波與關閉車站是遊戲的設計。',
    per: 4, best: 3, good: 5,
    sides: {
      R: {
        ...RULE, id: 'new-year-city-R', name: '跨年散場', place: 1, dirs: [1], park: { t0: 3 }, shut: { ...shut101, own: nearOf('R', SHUT_101)! },
        story: '看煙火的人先到。台北101/世貿站關閉，都擠到象山與信義安和。', tip: '第一波馬上就來。預備車停在廣慈/奉天宮站後面，幾分鐘就到。',
        waves: wavesOf('R', NEW_YEAR, SHUT_101),
      },
      BL: {
        ...RULE, id: 'new-year-city-BL', name: '跨年散場', place: 17, dirs: [-1], park: {}, shut: shut101,
        story: '晚會散場的人比較晚到，但是更多。', tip: '第二波才是最多人的時候。車從昆陽機廠開來，要先排好。',
        waves: wavesOf('BL', NEW_YEAR, SHUT_101),
      },
    },
  },
  {
    id: 'riverside-city', name: '大稻埕煙火大會', lines: ['G', 'O'], hour: 21,
    story: '大稻埕的煙火放完了。往松山新店線的人分到北門和中山；往中和新蘆線的人都擠在大橋頭，還要分去迴龍和蘆洲。',
    tip: '北門一帶每超過上限十幾分鐘，大約要 1 組。大橋頭的一組車只能去一條支線，也要留車。',
    source: '人數依 2026 年夏天三場煙火的真實運量改編：大橋頭放大得比北門多，中山的人數是遊戲的設計。',
    per: 4, best: 3, good: 5,
    sides: {
      G: {
        ...RULE, hour: 21, grace: 150, id: 'riverside-city-G', name: '大稻埕煙火大會', place: 6, dirs: [1], park: { t0: 3 },
        story: '看煙火的人先走到北門和中山。', tip: '人很快就來。太早到的車載不滿，等月台人多一點再進站。',
        waves: wave(32000, [11, 19, 35], [[6, 0.65, 0], [5, 0.35, 0]]),
      },
      O: {
        ...RULE, hour: 21, grace: 150, id: 'riverside-city-O', name: '大稻埕煙火大會', place: 11, dirs: [1], park: { t0: 3 },
        story: '走到大橋頭的人晚一點到，有人要去迴龍，也有人要去蘆洲。', tip: '往迴龍的車載不走要去蘆洲的人。先看哪一條支線等車的人多，再決定開往哪裡。車從南勢角開來，要先排好。',
        waves: wave(30000, [15, 30, 48], [[11, 1, 0]]),
      },
    },
  },
  {
    id: 'yodogawa-city', name: '淀川煙火', lines: ['KB', 'TZ'], hour: 20,
    story: '淀川的煙火放完了，看煙火的人都走進十三。往神戸和往寶塚的人各等一條線。京都線自己也很忙，車不能借過來。',
    tip: '十三的下一站就是大阪梅田，停在那裡的預備車幾分鐘就到。看兩條線夜間各開幾班，班次少的那條要多分幾組。',
    source: '每年夏天在十三一帶的淀川河岸放煙火是真的。人數、兩條線各佔幾成，都是遊戲的設計。',
    per: 4, best: 3, good: 5,
    sides: {
      KB: {
        ...RULE, hour: 20, grace: 300, id: 'yodogawa-city-KB', name: '淀川煙火', place: 2, dirs: [1], park: { t0: 3 },
        story: '往神戸的人等在十三。', tip: '從大阪梅田開來的車幾分鐘就到，太早到會載不滿。',
        waves: wave(32000, [3, 20, 55], [[2, 1, 0]]),
      },
      TZ: {
        ...RULE, hour: 20, grace: 300, id: 'yodogawa-city-TZ', name: '淀川煙火', place: 2, dirs: [1], park: { t0: 3 },
        story: '往寶塚的人也等在十三。', tip: '人比神戸線少一點，但宝塚線的夜間班次也可能比較少。',
        waves: wave(28000, [3, 20, 55], [[2, 1, 0]]),
      },
    },
  },
  {
    id: 'sunrise-city', name: '元旦清晨', lines: ['KK', 'DS'], hour: 5,
    story: '元旦早上五點多，天還沒亮。要去三浦海岸看日出的人，擠在横浜，都要坐到金沢文庫再往南。在川崎大師參拜了一整晚的人，也正要回家。',
    tip: '京急本線一組要接成 8 節，大師線一組只有 4 節。同樣 8 節車，要給看日出的人，還是參拜的人？',
    source: '元旦有開往三浦海岸的加班車，大師線也有新年的班次，這些是真的。兩邊同時擠滿、共用同一批車與人數，都是遊戲的設計。',
    split: { size: 4, cost: [2, 1] }, per: 9, best: 5, good: 7,
    sides: {
      KK: {
        ...RULE, hour: 5, grace: 240, cars: 8, keep: true, id: 'sunrise-city-KK', name: '元旦清晨', place: 24, dirs: [1], park: {}, to: 36, rest: 200,
        story: '要去看日出的人等在横浜。', tip: '一組有 8 節，載得多，也用掉兩倍的車。車庫在神奈川新町，幾分鐘就到横浜。',
        waves: wave(24000, [3, 18, 45], [[24, 1, 0]]),
      },
      DS: {
        ...RULE, hour: 5, grace: 240, limit: 1300, perDot: 30, dwell: 45, keep: true, id: 'sunrise-city-DS', name: '元旦清晨', place: 3, dirs: [-1], park: {},
        story: '參拜完的人等在川崎大師。', tip: '一組只有 4 節，載不了多少人，要隔開幾分鐘。',
        waves: wave(8300, [6, 22, 48], [[3, 1, 0]]),
      },
    },
  },
];
