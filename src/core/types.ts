import type { Params } from './params.ts';
import type { RingResult } from './ring.ts';

/** 時間一律用整數秒；距離用公里。 */
export type Dir = 1 | -1; // 1：站號遞增方向，-1：站號遞減方向

export interface Station {
  code: string;
  name: string;
  en: string;
  km: number;
  /** 早尖峰一小時進站、出站人數 */
  inn: number;
  out: number;
  /** 轉入與轉出的人數，只有真實客流才有；沒有轉乘或沒有資料時為 null */
  transfer: number | null;
}

export interface Line {
  id: string;
  code: string;
  name: string;
  name2: string;
  stations: Station[]; // km 是離第 0 站的距離；支線上的站是分岔站的 km 加上之後的距離
  /** 有支線時，各站往第 0 站的前一站；第 0 站是 -1。支線接在主線後面編號。沒有寫就是 i - 1。沿線移動一律用 route.ts */
  parent?: number[];
  /** 環狀線：從一站剪開，[起點, 終點] 是同一站，起點是 0。規則見 ring.ts */
  ring?: [number, number];
  /** 有專用折返月台的分岔站：從支線開來、以這裡為終點的車停在自己的月台，不和正線的車搶軌道 */
  bay?: number[];
  /** 尖峰主要方向 */
  peakDir: Dir;
  /** 排班時先排哪個方向，全天相同，同一份班表才不會到了傍晚就換一套時刻。沒有時是 peakDir */
  first?: Dir;
  /** 真實客流的起訖人數，[上車站][下車站]。沒有時由各站進出人數推算 */
  od?: number[][];
  /** 各站一整天的人數，決定施工要佔多少額度。沒有時用進出人數 */
  busy?: number[];
  /** 住在各站附近、在各站附近上班的人數，決定散場的人往哪裡去。沒有時用進出人數 */
  homes?: { live: number[]; work: number[] };
  /** 別線的車固定到站時，會有一批人走過來轉乘 */
  meets?: Meet[];
  /** 車型與行車間隔。沒有寫就用共用的參數 */
  params?: Params;
  /** 車分成幾批，不能互相代替。of 是車種代號的開頭；沒有寫的那一批排最後，收其他全部。加起來等於車輛上限 */
  pools?: { name: string; of?: string; fleet: number }[];
  /** 列車長度可以不同的路線，車輛以「節」計算。base 是 params.capacity 對應的節數，也是沒有指定時的長度；sizes 是能選的長度；spare 是一組預備車幾節；
   * couple 是能加掛與切離的站，每次 add 節，多停 time 秒；platforms 是各站月台停得下幾節 */
  cars?: { base: number; sizes: number[]; spare: number; couple: number[]; add: number; time: number; platforms: number[] };
  /** 開進支線要掉頭的分岔站：開往 to 那條支線的車，在 at 站換方向，多停 time 秒，所以一定要停那一站 */
  flip?: { at: number; to: number; time: number };
  /** 待避線只有一個方向能用的站：站 → 方向 */
  oneway?: Record<number, Dir>;
  /** 增建軌道上沒有月台的站，依大站分段；整段都不停的車走快車軌，停任何一站就走慢車軌；快車軌加蓋月台（hardware.platform）的站可以停。沒有寫就是有通過站的車都走快車軌 */
  slowOnly?: number[][];
  /** 尖峰的人往反方向走的區間：從市區開往機場的支線，早上是進機場的人多。那幾段的「最擠」看另一個方向 */
  against?: number[];
  /** 單線：各站有幾股軌道，兩站之間都只有一股。規則見 single.ts */
  single?: number[];
  /** 只有這幾個區間是單線，其他都有兩股軌道。規則見 mono.ts */
  mono?: number[];
  /** 單線上只有一股軌道的站：蓋了交會側線（hardware.passing）才有兩股，兩個方向的車才能在那裡交會 */
  bare?: number[];
  /** 時刻由系統決定的時段：單線自動對準轉乘。只在計算時加上 */
  fit?: true;
  /** 在地下的車站，施工較貴 */
  under?: number[];
}

/** 轉乘：別線的車每 every 秒到一班，第一班在整點後 at 秒，走 walk 秒到月台。people 是一小時走過來的人數 */
export interface Meet { i: number; from: string; every: number; at: number; walk: number; people: number; /** 反過來：這條線的人下車後，走過去等別線的車。at 是別線的車開走的時刻 */ out?: true }

/** [往站號遞增方向, 往站號遞減方向] */
export type Departs = [number[], number[]];

export interface Service {
  id: string;
  name: string;
  color: string;
  /** 顏色相同的車種用花紋分辨：中央白線、白點 */
  pattern?: 'stripe' | 'dot';
  from: number; // 站索引，from < to；有支線時 from 要在 to 的上游
  to: number;
  skip: number[];
  /** 從起站發車的時刻（整點起的秒數），每小時重複 */
  departs: Departs;
  /** 自動錯開：整組前後移動以避開其他車；關閉時完全照 departs */
  auto: boolean;
  /** 玩家手動指定的停車秒數；沒有列出的站由系統設為足夠上下車的秒數 */
  dwell?: Record<number, number>;
  /** 幾節車廂；沒有寫就是 line.cars.base。只有 line.cars 的路線才有 */
  cars?: number;
  /** 在 at 站加掛或切離 cars 節：side 那一側（往起站或往訖站）比較長 */
  couple?: { at: number; cars: number; side: 'from' | 'to' };
  /** 只在這些站停下來讓快車先過；沒有寫就由系統挑 */
  yields?: number[];
  /** 從一條支線開到另一條支線的車，拆成兩種車來寫，都從分岔站開始；這裡是另一半的代號。兩半的班次相同，在分岔站換方向後接成同一班，見 mates.ts */
  mate?: string;
  /** 直通車在這條線上的一半：from 是跨線的站，在那裡不掉頭，直接開進另一條線。只由 through.ts 產生，不存檔 */
  link?: true;
}

/** 橫渡線方向照畫面上的形狀；siding 是袋狀軌 */
export type Points = '/' | '\\' | 'x' | 'siding';

export interface Hardware {
  /** 兩站之間的設備，索引 k 表示 k 站到 k+1 站；有支線時是 k+1 站的上游到 k+1 站 */
  points: Record<number, Points>;
  passing: number[]; // 有待避線的站：通過的快車可以超車，要停靠的快車不行
  platform: number[]; // 其中改建成多月台的站：快慢車同時停靠，換車更快。line.slowOnly 的站不必有待避線，表示快車軌也蓋了月台
  quad: number[]; // 增建軌道的區間：索引 k 表示 k 站到 k+1 站，快車走外側兩股
  long: boolean; // 月台與車輛加長
  signal?: true; // 號誌更新：兩班車可以隔得更近。只有 params.quick 的路線才有
  depot: number[]; // 有機廠的站
}

export interface Plan {
  services: Service[]; // 順序就是色帶由上到下的順序
  hardware: Hardware;
  /** 早尖峰以外的時段，每小時幾班；0 是停開，沒有寫就沿用早尖峰。[時段][車種 id] */
  times?: Partial<Record<'noon' | 'pm' | 'night', Record<string, number>>>;
  /** 環狀線：一輪各格放哪種車，早上與晚上各一份；stop 是快車每站都停。services 由早上的五格算出來 */
  slots?: { am: string; pm: string; stop?: true };
}

export interface Stop {
  i: number; // 站索引；k + .5 表示區間 k 的袋狀軌
  arr: number;
  dep: number;
  stops: boolean;
}

export interface Train {
  service: number; // Plan.services 的索引
  dir: Dir;
  run: Stop[]; // 依行進順序
  alt?: boolean; // 在交叉橫渡線旁掉頭時，改走另一股
  fast?: boolean; // 走增建的軌道
  outer?: number[]; // 快車軌上有些站沒有月台的路線：走快車軌的是哪幾個區間
  link?: true; // 直通車：在 from 端接到另一條線。到達那裡時，run 最後一站的 dep 是開進另一條線的時刻
}

export interface Conflict {
  /** stay：掉頭後沒有班次可接，一直佔著側線；empty：側線裡沒有車可以開這一班；single：單線上同時有兩班車；full：單線的車站沒有空的軌道 */
  kind: 'overtake' | 'close' | 'platform' | 'turn' | 'siding' | 'loop' | 'stay' | 'empty' | 'single' | 'full';
  dir: Dir;
  a: number; // 列車索引
  b: number;
  time: number;
  km: number;
  at: number; // 站索引
  to: number;
  short: number; // 差幾秒
}

export interface Assignment {
  /** [車種][區間]，混雜率 %；沒有車為 null */
  crowd: (number | null)[][];
  /** [車種][站]，平均每班車上下車人數 */
  exchange: number[][];
  /** 搭乘人次（已指派） */
  riders: number;
  /** [這個方向的第幾班車][站]，上車與下車人數 */
  on: number[][];
  off: number[][];
  /** 沒有車可搭的人數 */
  stranded: number;
  /** 各起訖平均旅行時間（秒，含等車），[起][訖] */
  time: number[][];
  /** 有接成同一班的車時才有：[這個方向的第幾班車] 坐著過分岔站、沒有下車的人 */
  stay?: number[]; across?: { direct: number; change: number };
}

/** 一班車在各站的上下車人數，索引為站 */
export interface Riders { on: number[]; off: number[]; /** 直通車才有：坐著跨過轉乘站、沒有下車的人。這些人算在 on 或 off 的跨線站裡，但不在月台上 */ stay?: number }

export interface Result {
  trains: Train[];
  riders: Riders[]; // 與 trains 同順序
  /** [車種]各站實際採用的停車秒數，含系統自動設定的部分 */
  dwell: Record<number, number>[];
  conflicts: Conflict[];
  noTurn: { service: number; station: number }[]; // 起訖站無法掉頭
  up: Assignment; // 主要方向
  down: Assignment; // 反方向
  peak: { value: number; service: number; section: number } | null;
  /** 排時刻時先排哪個方向；沒有寫就依路線的設定 */
  first?: Dir;
  fleet: number;
  capacity: number; // 每列車定員
  /** [車種][站]，上下車所需秒數；通過站與起訖站為 null */
  need: (number | null)[][];
  farMin: number;
  /** 有 line.bare 的路線才有：開進單線的車，平均每班在車站多停幾分，等對向的車離開 */
  cross?: number;
  /** 只有環狀線才有：要換車的人、被甩出去的人 */
  ring?: RingResult;
  localMin: number;
  /** 有從支線直接開到另一條支線的車時才有：每小時坐到底、不必換車的人，以及仍然在分岔站換車的人 */
  across?: { direct: number; change: number };
  /** 只有慢車軌有月台的站：從各站上車的人平均幾分到 */
  spotMin?: Record<number, number>;
}
