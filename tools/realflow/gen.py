# 第三步：取出早尖峰（8 時）與晚尖峰（18 時），寫成遊戲讀的檔案。月份與天數寫在下面的說明裡，換資料時一起改
import os
from route import *
def rows(m): return '[\n'+''.join('    ['+','.join(str(round(v)) for v in r)+'],\n' for r in m)+'  ]'
out='''/**
 * 臺北捷運真實客流：2026 年 11 月的 21 個平日平均，只取會搭到淡水信義線的旅客。
 * 來源：臺北大眾捷運股份有限公司「臺北捷運每日分時各站OD流量統計資料」，政府資料開放授權條款第 1 版。
 * 原始資料只有進站與出站。跨線旅客在哪裡轉乘，是用 tools/realflow 依最短旅行時間推估的。
 * 由程式產生，不要手改；重新產生的方法見 tools/realflow/README.md。
 */
export interface RealFlow { /** 幾點開始的一小時 */ hour: number; /** [上車站][下車站]，每小時人數 */ od: number[][]; /** 上車的人之中，由別線轉入的 */ tin: number[]; /** 下車的人之中，要轉往別線的 */ tout: number[] }
export const MONTH = '2026 年 11 月';
'''
for n,h in(('AM','08'),('PM','18')):
    od,ti,to=build(h); out+=f"export const {n}: RealFlow = {{\n  hour: {int(h)},\n  od: {rows(od)},\n  tin: [{','.join(str(round(x)) for x in ti)}],\n  tout: [{','.join(str(round(x)) for x in to)}],\n}};\n"
open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','realFlow.ts'),'w',encoding='utf-8',newline='\n').write(out)
