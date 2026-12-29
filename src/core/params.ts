/** 調整用參數：全部集中在這裡，不寫死在程式裡。 */
export const PARAMS = {
  speedKmh: 70, // 【最高速度】
  stopLoss: 30, // 【每次停車的加減速損失】秒
  dwell: 25, // 【停站時間】秒，各站未另外設定時使用
  doorBase: 10, // 【開關門時間】秒
  doorRate: 40, // 【每秒上下車人數】整列車
  headway: 90, // 【最小行車間隔】秒
  quick: 0, // 【號誌更新後的最小行車間隔】秒，0 是這條路線不能更新
  platformClear: 40, // 【月台清空時間】秒
  transferTime: 30, // 【換車所需時間】秒
  transferPenalty: 120, // 【換車的心理負擔】秒
  sameTime: 10, // 【同月台換車時間】秒，多月台的站使用
  samePenalty: 30, // 【同月台換車的心理負擔】秒
  capacity: 1680, // 【每列車定員】
  longer: 4 / 3, // 【加長後的定員倍數】6 節改成 8 節
  turnback: 300, // 【終點折返時間】秒
  quickTurn: 180, // 【月台折返時間】秒，在多月台直接掉頭，不必開進袋狀軌
  sidingClear: 45, // 【發車前幾秒離開袋狀軌】開到月台讓旅客上車
  crossTime: 60, // 【掉頭時穿越正線的時間】秒
  maxHold: 420, // 【最長待避時間】秒
  crowdStart: 0.8, // 【開始在意擁擠的混雜率】
  crowdWeight: 0.8, // 【擁擠時的時間感受】
  demand: 1.28, // 【客流倍率】
  gravityKm: 18, // 【旅行距離傾向】
};
export type Params = typeof PARAMS;
/** 這條路線的參數：車型與行車間隔可以和別條不同 */
export const paramsOf = (line: { params?: Params }): Params => line.params ?? PARAMS;
/** 每列車定員，依車輛有沒有加長 */
export const seats = (hw: { long: boolean }, p: Params = PARAMS) => Math.round(p.capacity * (hw.long ? p.longer : 1));
/** 依設施調整過的參數：加長後的定員、號誌更新後的行車間隔 */
export const tuned = (hw: { long: boolean; signal?: true }, p: Params): Params => ({ ...p, capacity: seats(hw, p), ...(hw.signal && p.quick && { headway: p.quick }) });

/** 可選的每小時班次：都能整除一小時，班表才會每小時重複 */
export const PER_HOUR = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24];
export const HOUR = 3600;
