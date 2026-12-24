# 第三步：取出 6 時到 23 時，寫成遊戲讀的檔案。月份與天數寫在下面的說明裡，換資料時一起改
import os
from route import *
def row(r): return ','.join(str(round(v)) for v in r)
def rows(m): return '[\n'+''.join('    ['+row(r)+'],\n' for r in m)+'  ]'
out='''/**
 * 臺北捷運真實客流：2026 年 11 月的 21 個平日平均，只取會搭到淡水信義線的旅客。
 * 來源：臺北大眾捷運股份有限公司「臺北捷運每日分時各站OD流量統計資料」，政府資料開放授權條款第 1 版。
 * 原始資料只有進站與出站。跨線旅客在哪裡轉乘，是用 tools/realflow 依最短旅行時間推估的。
 * 由程式產生，不要手改；重新產生的方法見 tools/realflow/README.md。
 */
export interface RealFlow { /** 幾點開始的一小時 */ hour: number; /** [上車站][下車站]，每小時人數 */ od: number[][]; /** 上車的人之中，由別線轉入的 */ tin: number[]; /** 下車的人之中，要轉往別線的 */ tout: number[] }
export const MONTH = '2026 年 11 月';
/** 6 時到 23 時，每小時一張 */
export const FLOWS: RealFlow[] = [
'''
for h in range(6,24):
    od,ti,to=build('%02d'%h); out+=f"{{ hour: {h},\n  od: {rows(od)},\n  tin: [{row(ti)}],\n  tout: [{row(to)}],\n}},\n"
out+='];\n'
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','realFlow.ts'),'w',encoding='utf-8',newline='\n').write(out)
