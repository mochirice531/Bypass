import { bart, hankyu, jrOsaka, keikyu, london, own, taipeiMetro, taoyuan, type Theme } from '../theme.ts';
import { ORDER } from './lines/index.ts';
import { isOwn, systemOf, type LineId, type SystemId } from './network.ts';

/** 一個鐵路系統：有哪些路線、長什麼樣子、怎麼介紹自己。進度各存一份，額度也不互通 */
export interface System {
  id: SystemId;
  name: string; /** 畫面上的短名 */ short: string; en: string;
  /** 和別的系統哪裡不同，一句話 */ about: string;
  /** 路線依畫面由上到下的順序；沒有做好的也列出來 */ order: LineId[];
  /** 路網圖上先畫的在下面 */ draw: LineId[];
  /** 第一次玩從哪一條開始 */ first: LineId;
  /** 那一條是一步一步的新手教學 */ tutorial?: true;
  /** 【完成這個系統要幾件城市事件】 */ finale: number;
  done: string;
  /** 選擇系統的頁面：資料來源與聲明 */ foot: string; own: string;
  theme: Theme;
}
export const SYSTEMS: Record<SystemId, System> = {
  taipei: {
    id: 'taipei', name: '臺北捷運', short: '臺北', en: 'Taipei Metro', about: '人都往市中心擠。車要開多密、在哪裡折返？',
    order: ORDER.taipei, draw: ['LG', 'Y', 'BR', 'O', 'G', 'BL', 'R'], first: 'R', tutorial: true, finale: 2,
    done: '五條線都排好了，兩件城市事件也撐過去了。',
    foot: '客流取自臺北捷運公開資料，路網圖為自行繪製的示意圖。', own: '非臺北捷運官方作品。', theme: taipeiMetro,
  },
  hankyu: {
    id: 'hankyu', name: '阪急電鐵', short: '阪急', en: 'Hankyu Railway', about: '同一條軌道上有七種車。停哪些站，決定人會搭哪一班。',
    order: ['KB', 'TZ', 'KT'], draw: ['KT', 'TZ', 'KB'], first: 'KB', finale: 2,
    done: '三條線都排好了。煙火散場撐過去了，在十三換車也接得上。',
    foot: '客流是依公開的各站人數推估的，路網圖為自行繪製的示意圖。', own: '非阪急電鐵官方作品。', theme: hankyu,
  },
  taoyuan: {
    id: 'taoyuan', name: '桃園捷運', short: '桃園', en: 'Taoyuan Metro', about: '上班的人和趕飛機的人搭同一條線。要不要讓直達車多停幾站？',
    order: ORDER.taoyuan, draw: ['A'], first: 'A', finale: 0,
    done: '機場捷運排好了。上班的人不擠，趕飛機的人也來得及。',
    foot: '客流是依公開的各站人數推估的，路網圖為自行繪製的示意圖。', own: '非桃園捷運官方作品。', theme: taoyuan,
  },
  keikyu: {
    id: 'keikyu', name: '京急電鐵', short: '京急', en: 'Keikyu', about: '車可以接長，也能在半路加掛。要多開一班，還是把車接長？',
    order: ORDER.keikyu, draw: ['HA', 'DS', 'KK'], first: 'KK', finale: 1,
    done: '三條線都排好了。往機場的車接得上，元旦清晨也撐過去了。',
    foot: '客流是依公開的各站人數推估的，路網圖為自行繪製的示意圖。', own: '非京急電鐵官方作品。', theme: keikyu,
  },
  bart: {
    id: 'bart', name: '舊金山灣區捷運', short: '灣區', en: 'San Francisco Bay Area', about: '四條支線擠進一條海底隧道。多給一邊，另一邊就要少。',
    order: ORDER.bart, draw: ['TB'], first: 'TB', finale: 0,
    done: '四條支線的人都過了海，球賽散場也撐過去了。',
    foot: '客流是依公開的各站人數推估的，路網圖為自行繪製的示意圖。', own: '非灣區捷運（BART）官方作品。', theme: bart,
  },
  london: {
    id: 'london', name: '倫敦地鐵', short: '倫敦', en: 'London', about: '1863 年開業，世界最早的地鐵。快車軌已經有了，誰可以走？',
    order: ORDER.london, draw: ['ML'], first: 'ML', finale: 0,
    done: '四個終點的人都準時進城，球場散場也撐過去了。',
    foot: '客流是依公開的各站人數推估的，路網圖為自行繪製的示意圖。', own: '非倫敦交通局（TfL）官方作品。', theme: london,
  },
  osaka: {
    id: 'osaka', name: 'JR 大阪', short: '大阪', en: 'JR Osaka', about: '在著名的大阪離心機中，環上每 15 分鐘只放得下五班車，該開去哪呢？',
    order: ORDER.osaka, draw: ['JO'], first: 'JO', finale: 0,
    done: '郊外的人直接進城，想繞圈的人也不會被甩出去。',
    foot: '客流是依公開的各站人數推估的，路網圖為自行繪製的示意圖。', own: '非 JR 西日本官方作品。', theme: jrOsaka,
  },
};
export const SYSTEM_IDS = Object.keys(SYSTEMS) as SystemId[];
/** 自製路線：名稱、樣式與聲明。不在選擇系統的頁面，沒有主線 */
const OWN: Pick<System, 'name' | 'own' | 'theme'> = { name: '自製路線', own: '玩家自製，不是官方作品。', theme: own };
export const systemFor = (id: LineId): Pick<System, 'name' | 'own' | 'theme'> => (isOwn(id) ? OWN : SYSTEMS[systemOf(id)]);
