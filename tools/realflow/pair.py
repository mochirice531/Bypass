# 第五步：跨線直通車用的配對。取出在中正紀念堂往來松山新店線（古亭…新店）與淡水信義線（台大醫院…淡水）的旅客，寫成 src/data/flow/cks.ts
# 先跑過 agg.py。用法：python pair.py [--check]。--check 只印檢核數字，不寫檔
# 路徑與 gen.py、lines.py 相同（route.py 的最短旅行時間）。同一條路徑上「松山新店線的一段」緊接「淡水信義線的一段」，兩段在中正紀念堂相接，才算一對
import collections,os,sys
ARGS=sys.argv[1:]; sys.argv=sys.argv[:1]; sys.dont_write_bytecode=True # route.py 會把第一個參數當成換車分鐘數
from route import A,L,names,paths
AT='中正紀念堂'; HOURS=range(6,24)
SIDE={k:(v[v.index(AT)+1:]) for k,v in {'G':L['G'][::-1],'R':L['R']}.items()} # 跨線站之後，往編號遞增方向的各站
IX={k:{x:i for i,x in enumerate(v)} for k,v in SIDE.items()}
def cross(path):
    '''這條路徑若在跨線站換車，傳回 (從哪條線來, 那條線上哪一站上車, 另一條線上哪一站下車)；沒有就傳回 None'''
    for n in range(len(path)-1):
        (a,x),(b,y)=path[n],path[n+1]
        if x!=AT or y!=AT or {a,b}!={'G','R'}: continue
        i=n; j=n+1
        while path[i-1][0]==a: i-=1
        while path[j+1][0]==b: j+=1
        s,t=path[i][1],path[j][1]
        if s in IX[a] and t in IX[b]: return a,IX[a][s],IX[b][t]
    return None
def whole(m):
    '''四捨五入成整數，且每一列、每一欄的和不超過原本的和，才不會大於兩條線自己的客流'''
    row=[round(sum(r)) for r in m]; col=[round(sum(c)) for c in zip(*m)]; out=[[int(v) for v in r] for r in m]
    row=[a-sum(r) for a,r in zip(row,out)]; col=[a-sum(c) for a,c in zip(col,zip(*out))]
    for f,i,j in sorted(((v-int(v),i,j) for i,r in enumerate(m) for j,v in enumerate(r)),reverse=True):
        if f>0 and row[i]>0 and col[j]>0: out[i][j]+=1; row[i]-=1; col[j]-=1
    return out
def extract():
    dem=collections.defaultdict(lambda:collections.defaultdict(list)); g,r=len(SIDE['G']),len(SIDE['R'])
    f={h:{'G':[[0.0]*r for _ in range(g)],'R':[[0.0]*g for _ in range(r)]} for h in HOURS}
    for h,a,b,v in A['od']:
        if a!=b and int(h) in HOURS: dem[a][b].append((int(h),v))
    for o in sorted(names):
        p=paths(o)
        for t in dem[o]:
            u=('out',t); path=[u]
            while u in p: u=p[u]; path.append(u)
            c=cross(path[::-1])
            if c:
                for h,v in dem[o][t]: f[h][c[0]][c[1]][c[2]]+=v
    return {h:(whole(x['G']),whole(x['R'])) for h,x in f.items()}
def text(f):
    rows=lambda m:'[\n'+''.join('    ['+','.join(map(str,r))+'],\n' for r in m)+'  ]'
    return '''/**
 * 臺北捷運真實客流：2026 年 11 月的 21 個平日平均，只取在中正紀念堂換車、往來松山新店線（古亭到新店）與淡水信義線（台大醫院到淡水）的旅客。
 * 前後還要再轉其他路線的人也算在內，記在他搭這兩條線時上車、下車的那一站。這些人是 G.ts 與 realFlow.ts 裡轉乘旅客的一部分。
 * 來源：臺北大眾捷運股份有限公司「臺北捷運每日分時各站OD流量統計資料」，政府資料開放授權條款第 1 版。
 * 原始資料只有進站與出站。跨線旅客在哪裡轉乘，是用 tools/realflow 依最短旅行時間推估的。
 * 由程式產生，不要手改；重新產生的方法見 tools/realflow/README.md。
 */
/**
 * 6 時到 23 時，每小時一張。
 * to0[i][k]：松山新店線第 10+i 站 → 淡水信義線第 8+k 站；to1[k][i]：反方向
 */
export const PAIRS: { hour: number; to0: number[][]; to1: number[][] }[] = [
'''+''.join(f'{{ hour: {h},\n  to0: {rows(a)},\n  to1: {rows(b)},\n}},\n' for h,(a,b) in f.items())+'];\n'
if __name__=='__main__':
    f=extract()
    for h in f:
        a,b=f[h]; print(f'{h:02d} 時 往淡水 {sum(map(sum,a))}，往新店 {sum(map(sum,b))}')
        if h in (8,18):
            for m,x,y in ((a,'G','R'),(b,'R','G')):
                top=sorted(((v,SIDE[x][i],SIDE[y][j]) for i,r in enumerate(m) for j,v in enumerate(r)),reverse=True)[:6]
                print('  '+'、'.join(f'{s}→{t} {v}' for v,s,t in top))
    if '--check' not in ARGS:
        to=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','data','flow','cks.ts')
        open(to,'w',encoding='utf-8',newline='\n').write(text(f))
