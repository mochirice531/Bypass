# 第四步：其他路線。取出每對起訖站的路徑落在該線上的各段，寫成 src/data/flow/<代號>.ts
# 淡水信義線的 realFlow.ts 仍由 gen.py 產生，這裡不碰它
# 用法：python lines.py [--check] [代號…]。不寫代號就產生全部；--check 只印檢核數字，不寫檔
import collections,os,sys
ARGS=sys.argv[1:]; sys.argv=sys.argv[:1]; sys.dont_write_bytecode=True # route.py 會把第一個參數當成換車分鐘數
from route import A,L,names,paths
HOURS=range(6,24)
# 代號:（檔頭用的說明, route.py 裡屬於這條線的路段, 主線, 支線, 支線接在主線的哪一站）。編號依序是主線、支線
LINES={
'BL':('板南線',{'BL'},L['BL'],[],None),
'G':('松山新店線（不含小碧潭，小碧潭的旅客在七張算成轉乘）',{'G'},L['G'][::-1],[],None),
'Gx':('松山新店線（含小碧潭支線，小碧潭的上一站是七張）',{'G','GX'},L['G'][::-1],L['GX'][1:],'七張'),
'BR':('文湖線',{'BR'},L['BR'],[],None),
'O':('中和新蘆線（迴龍與蘆洲兩條支線在大橋頭會合，三重國小的上一站是大橋頭）',{'O1','O2'},L['O1'],L['O2'][1:],'大橋頭站'),
'Y':('環狀線第一階段',{'Y'},L['Y'],[],None),
'Rx':('淡水信義線（含新北投支線，新北投的上一站是北投）',{'R','RX'},L['R'],L['RX'][1:],'北投'),
}
class Line:
    def __init__(s,id):
        s.title,s.keys,main,branch,join=LINES[id]; s.id=id; s.st=main+branch; s.n=len(s.st); s.ix={x:i for i,x in enumerate(s.st)}
        s.par=[i-1 for i in range(s.n)]
        if branch: s.par[len(main)]=s.ix[join]
    def split(s,run):
        '''一段連續搭乘。先往編號 0 的方向、再折往另一條支線，就要在折返的那一站換車，拆成兩趟'''
        cut=[0]
        for k in range(1,len(run)-1):
            if s.par[run[k-1]]==run[k] and s.par[run[k+1]]==run[k]: cut.append(k)
        cut.append(len(run)-1)
        return [(run[a],run[b]) for a,b in zip(cut,cut[1:])]
    def trips(s,path):
        '''路徑上每一段連續搭乘各算一趟；離開這條線又搭回來，就是兩趟，各自記轉乘。傳回 [(上車站,下車站,轉入?,轉出?)]'''
        out=[]; i=0
        while i<len(path):
            if path[i][0] not in s.keys: i+=1; continue
            j=i
            while path[j+1][0] in s.keys: j+=1
            run=[]
            for _,x in path[i:j+1]:
                if not run or run[-1]!=s.ix[x]: run.append(s.ix[x])
            if len(run)>1:
                t=s.split(run)
                out+=[(a,b,k>0 or path[i-1][0]!='in',k<len(t)-1 or path[j+1][0]!='out') for k,(a,b) in enumerate(t)]
            i=j+1
        return out
def extract(ids):
    '''{代號: {小時: (od,tin,tout)}}，尚未四捨五入；另傳回同一條線搭兩次以上的起訖站'''
    ls=[Line(i) for i in ids]; dem=collections.defaultdict(lambda:collections.defaultdict(list)); twice=collections.defaultdict(set)
    for h,a,b,v in A['od']:
        if a!=b and int(h) in HOURS: dem[a][b].append((int(h),v))
    f={l.id:{h:([[0.0]*l.n for _ in l.st],[0.0]*l.n,[0.0]*l.n) for h in HOURS} for l in ls}
    for o in sorted(names):
        p=paths(o)
        for t in dem[o]:
            u=('out',t); path=[u]
            while u in p: u=p[u]; path.append(u)
            path.reverse()
            for l in ls:
                tr=l.trips(path)
                if len(tr)>1: twice[l.id].add((o,t))
                for a,b,x,y in tr:
                    for h,v in dem[o][t]:
                        od,ti,to=f[l.id][h]; od[a][b]+=v
                        if x: ti[a]+=v
                        if y: to[b]+=v
    return ls,f,twice
def loads(l,od):
    '''每個區間的人數：away[i] 是上一站→i（離開編號 0），back[i] 是 i→上一站'''
    away=[0.0]*l.n; back=[0.0]*l.n
    up=[[] for _ in l.st]
    for i in range(l.n):
        j=i
        while j>=0: up[i].append(j); j=l.par[j]
    for a in range(l.n):
        for b in range(l.n):
            v=od[a][b]
            if v:
                for x in up[a]:
                    if x not in up[b]: back[x]+=v
                for x in up[b]:
                    if x not in up[a]: away[x]+=v
    return away,back
def row(r): return ','.join(str(round(v)) for v in r)
def rows(m): return '[\n'+''.join('    ['+row(r)+'],\n' for r in m)+'  ]'
def text(l,f):
    out=f'''/**
 * 臺北捷運真實客流：2026 年 11 月的 21 個平日平均，只取會搭到{l.title}的旅客。
 * 編號從 0 開始，依序是{l.st[0]}到{l.st[len(LINES[l.id][2])-1]}{'，再接'+'、'.join(LINES[l.id][3]) if LINES[l.id][3] else ''}，共 {l.n} 站。
 * 來源：臺北大眾捷運股份有限公司「臺北捷運每日分時各站OD流量統計資料」，政府資料開放授權條款第 1 版。
 * 原始資料只有進站與出站。跨線旅客在哪裡轉乘，是用 tools/realflow 依最短旅行時間推估的。
 * 由程式產生，不要手改；重新產生的方法見 tools/realflow/README.md。
 */
import type {{ RealFlow }} from '../realFlow.ts';
/** 6 時到 23 時，每小時一張 */
export const FLOWS: RealFlow[] = [
'''
    for h in HOURS:
        od,ti,to=f[h]; out+=f"{{ hour: {h},\n  od: {rows(od)},\n  tin: [{row(ti)}],\n  tout: [{row(to)}],\n}},\n"
    return out+'];\n'
def report(l,f,twice):
    print(f'\n{l.id} {l.n} 站，拆成兩趟以上的起訖站 {len(twice)} 對')
    for h in (8,13,18,21):
        od,ti,to=f[h]; w,k=loads(l,od); i=max(range(l.n),key=w.__getitem__); j=max(range(l.n),key=k.__getitem__)
        print(f'  {h:02d} 時 上車 {sum(map(sum,od)):.0f}；離開{l.st[0]} {w[i]:.0f} {l.st[l.par[i]]}→{l.st[i]}；往{l.st[0]} {k[j]:.0f} {l.st[j]}→{l.st[l.par[j]]}')
    top=lambda r:'、'.join(f'{l.st[i]} {r[i]:.0f}' for i in sorted(range(l.n),key=lambda i:-r[i])[:6] if r[i]>=.5)
    print('  08 時轉入',top(f[8][1])); print('  08 時轉出',top(f[8][2]))
if __name__=='__main__':
    check='--check' in ARGS; ids=[a for a in ARGS if a!='--check'] or list(LINES)
    assert all(i in LINES for i in ids),'代號只能是 '+' '.join(LINES)
    ls,f,twice=extract(ids); to=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','flow')
    for l in ls:
        report(l,f[l.id],twice[l.id])
        if not check:
            os.makedirs(to,exist_ok=True); open(os.path.join(to,l.id+'.ts'),'w',encoding='utf-8',newline='\n').write(text(l,f[l.id]))
