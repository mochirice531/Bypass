import type { Draft, Kind, OwnStop } from './own.ts';

/** 站名、距離、大小（0 小、1 中、2 大、3 特大）、類型 */
type Raw = [name: string, en: string, gap: number, size: number, kind: Kind];
const line = (raw: Raw[]): OwnStop[] => raw.map(([name, en, gap, size, kind], i) => ({ name, en, gap: i ? gap : 0, size, kind }));
/**
 * 範本：名字、形狀與人數都是虛構的，不影射任何一條真實的路線。開局最擠都在 140% 到 260% 之間（tests/own.test.ts）。
 * 打開就有列車在跑，玩家只是改它。
 */
export interface Sample { key: string; about: string; draft: Omit<Draft, 'id'> }
const plain = { real: false, author: '', source: '', branches: {}, fast: [], headway: 100 };
export const SAMPLES: Sample[] = [
  { key: 'coast', about: '10 站，一端是市中心。最基本的一條', draft: {
    ...plain, name: '海岸線', en: 'Coast Line', code: 'C', color: '#1F6F5C', capacity: 1000, speed: 80, rate: 10,
    stops: line([
      ['港町', 'Harbour', 0, 3, 'work'], ['市場口', 'Market', 0.9, 2, 'work'], ['燈塔', 'Lighthouse', 1.1, 1, 'both'], ['鹽田', 'Saltfield', 1.6, 1, 'home'], ['松濱', 'Pine Shore', 1.4, 2, 'home'],
      ['白沙', 'White Sand', 1.8, 1, 'home'], ['望海', 'Seaview', 1.5, 2, 'home'], ['長堤', 'Long Pier', 2.1, 1, 'home'], ['漁港', 'Fishing Port', 1.9, 0, 'home'], ['岬角', 'The Cape', 2.4, 1, 'home'],
    ]) } },
  { key: 'twin', about: '14 站，一條支線。車要怎麼分？', draft: {
    ...plain, name: '雙子線', en: 'Twin Line', code: 'T', color: '#6B4AA0', capacity: 1450, speed: 80, rate: 12, branches: { 10: 4 },
    stops: line([
      ['中央廣場', 'Central Square', 0, 3, 'work'], ['劇場前', 'Theatre', 0.8, 2, 'work'], ['紡織廠', 'Mill', 1, 2, 'both'], ['河口', 'River Mouth', 1.2, 1, 'both'], ['雙橋', 'Twin Bridges', 1.3, 2, 'home'],
      ['東坡', 'East Slope', 1.5, 1, 'home'], ['果園', 'Orchard', 1.4, 2, 'home'], ['磨坊', 'Windmill', 1.7, 1, 'home'], ['新村', 'New Village', 1.5, 2, 'home'], ['東湖', 'East Lake', 2, 2, 'home'],
      ['西坡', 'West Slope', 1.4, 1, 'home'], ['石橋', 'Stone Bridge', 1.6, 0, 'home'], ['茶園', 'Tea Garden', 1.8, 1, 'home'], ['西湖口', 'West Lake', 2, 1, 'home'],
    ]) } },
  { key: 'airport', about: '12 站，有快車與慢車。兩種旅客搭同一條線', draft: {
    ...plain, name: '機場線', en: 'Airport Line', code: 'P', color: '#2F6DB5', capacity: 1150, speed: 110, headway: 110, rate: 8, fast: [0, 3, 7, 11],
    stops: line([
      ['總站', 'Terminus', 0, 3, 'work'], ['花市', 'Flower Market', 1.2, 1, 'both'], ['會展中心', 'Expo Centre', 1.4, 2, 'work'], ['轉運站', 'Interchange', 2, 2, 'both'], ['磚窯', 'Brickworks', 2.4, 1, 'home'], ['北原', 'North Field', 2.6, 1, 'home'],
      ['竹圍', 'Bamboo', 2.8, 1, 'home'], ['副都心', 'New Centre', 3, 2, 'both'], ['水庫', 'Reservoir', 3.4, 1, 'home'], ['貨運站', 'Cargo', 3.1, 0, 'work'], ['機場南', 'Airport South', 2.6, 1, 'home'], ['機場', 'Airport', 1.8, 2, 'both'],
    ]) } },
  { key: 'embrace', about: '20 站，市中心在中間。兩個方向都擠', draft: {
    ...plain, name: '城市環抱線', en: 'Crosstown Line', code: 'E', color: '#C2561A', capacity: 1300, speed: 80, rate: 12,
    stops: line([
      ['北門', 'North Gate', 0, 1, 'home'], ['梨園', 'Pear Grove', 1.3, 1, 'home'], ['學府', 'Academy', 1.2, 2, 'home'], ['舊城', 'Old Town', 1.4, 1, 'home'], ['藥草園', 'Herb Garden', 1.2, 2, 'home'], ['鐘樓', 'Clock Tower', 1.1, 1, 'both'], ['銀行街', 'Bank Street', 0.9, 2, 'work'],
      ['大廣場', 'Grand Square', 0.8, 3, 'work'], ['市政廳', 'City Hall', 0.8, 3, 'work'], ['百貨街', 'Arcade', 0.9, 2, 'work'], ['運河', 'Canal', 1, 1, 'both'], ['造船廠', 'Shipyard', 1.2, 2, 'both'], ['南門', 'South Gate', 1.3, 1, 'home'],
      ['槐樹', 'Locust Tree', 1.2, 2, 'home'], ['馬場', 'Racecourse', 1.4, 1, 'home'], ['小丘', 'Little Hill', 1.3, 2, 'home'], ['泉水', 'Springs', 1.5, 1, 'home'], ['蜂巢', 'Beehive', 1.4, 1, 'home'], ['南原', 'South Field', 1.6, 2, 'home'], ['終點村', 'Last Village', 1.9, 1, 'home'],
    ]) } },
];
