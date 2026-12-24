# 第二步：用最短旅行時間推估路徑，取出在淡水信義線上的那一段
import json,heapq,collections,sys
L={
'BR':'動物園 木柵 萬芳社區 萬芳醫院 辛亥 麟光 六張犁 科技大樓 大安 忠孝復興 南京復興 中山國中 松山機場 大直 劍南路 西湖 港墘 文德 內湖 大湖公園 葫洲 東湖 南港軟體園區 南港展覽館',
'R':'廣慈/奉天宮 象山 台北101/世貿 信義安和 大安 大安森林公園 東門 中正紀念堂 台大醫院 台北車站 中山 雙連 民權西路 圓山 劍潭 士林 芝山 明德 石牌 唭哩岸 奇岩 北投 復興崗 忠義 關渡 竹圍 紅樹林 淡水',
'RX':'北投 新北投',
'G':'新店 新店區公所 七張 大坪林 景美 萬隆 公館 台電大樓 古亭 中正紀念堂 小南門 西門 北門 中山 松江南京 南京復興 台北小巨蛋 南京三民 松山',
'GX':'七張 小碧潭',
'O1':'南勢角 景安 永安市場 頂溪 古亭 東門 忠孝新生 松江南京 行天宮 中山國小 民權西路 大橋頭站 台北橋 菜寮 三重 先嗇宮 頭前庄 新莊 輔大 丹鳳 迴龍',
'O2':'大橋頭站 三重國小 三和國中 徐匯中學 三民高中 蘆洲',
'BL':'頂埔 永寧 土城 海山 亞東醫院 府中 BL板橋 新埔 江子翠 龍山寺 西門 台北車站 善導寺 忠孝新生 忠孝復興 忠孝敦化 國父紀念館 市政府 永春 後山埤 昆陽 南港 南港展覽館',
'Y':'大坪林 十四張 秀朗橋 景平 景安 中和 橋和 中原 板新 Y板橋 新埔民生 頭前庄 幸福 新北產業園區'}
L={k:v.split() for k,v in L.items()}
STEP=2.1; CHANGE=float(sys.argv[1]) if len(sys.argv)>1 else 6 # 每站分鐘（含停車）；換車：走路加等車，與心理負擔
A=json.load(open('agg.json',encoding='utf-8')); names=set(A['stations']); mine={x for v in L.values() for x in v}
assert names==mine,(names^mine)
G=collections.defaultdict(list)
def e(a,b,w): G[a].append((b,w)); G[b].append((a,w))
for k,l in L.items():
    for i,x in enumerate(l):
        G[('in',x)].append(((k,x),0)); G[(k,x)].append((('out',x),0))
        if i: e((k,l[i-1]),(k,x),STEP)
at=collections.defaultdict(list)
for k,l in L.items():
    for x in l: at[x].append(k)
for x,ks in at.items():
    for i in range(len(ks)):
        for j in range(i): e((ks[i],x),(ks[j],x),4 if {ks[i],ks[j]}=={'O1','O2'} else CHANGE)
e(('BL','BL板橋'),('Y','Y板橋'),CHANGE+3); e(('BL','新埔'),('Y','新埔民生'),CHANGE+4)
R=L['R']; idx={x:i for i,x in enumerate(R)}
def paths(o):
    d={('in',o):0}; p={}; q=[(0,('in',o))]
    while q:
        c,u=heapq.heappop(q)
        if c>d[u]: continue
        for v,w in G[u]:
            if c+w<d.get(v,1e9)-1e-9: d[v]=c+w; p[v]=u; heapq.heappush(q,(c+w,v))
    return p
seg={}
for o in names:
    p=paths(o)
    for t in names:
        if t==o: continue
        u=('out',t); path=[u]
        while u in p: u=p[u]; path.append(u)
        path=[x for x in reversed(path)]; on=[x for x in path if x[0]=='R']
        if len(on)<2: continue
        a,b=on[0][1],on[-1][1]; prev=path[path.index(on[0])-1][0]; nxt=path[path.index(on[-1])+1][0]
        seg[(o,t)]=(idx[a],idx[b],prev!='in',nxt!='out')
def build(h):
    n=len(R); od=[[0.0]*n for _ in R]; tin=[0.0]*n; tout=[0.0]*n
    for hh,a,b,v in A['od']:
        if hh==h and (a,b) in seg:
            i,j,x,y=seg[(a,b)]; od[i][j]+=v
            if x: tin[i]+=v
            if y: tout[j]+=v
    return od,tin,tout
if __name__=='__main__':
    for h in ['07','08','09','17','18','19']:
        od,ti,to=build(h); n=len(R); s=lambda f:[round(sum(od[a][b] for a in range(n) for b in range(n) if f(a,b,k))) for k in range(n-1)]
        up=s(lambda a,b,k:a<=k<b); dn=s(lambda a,b,k:b<=k<a)
        print(h,'總',round(sum(map(sum,od))),'往淡水最擠',max(up),R[up.index(max(up))],'往廣慈最擠',max(dn),R[dn.index(max(dn))+1])
        if h in('08','18'): print('  up',up); print('  dn',dn); print('  轉入',[(R[i],round(x)) for i,x in enumerate(ti) if x>1],'\n  轉出',[(R[i],round(x)) for i,x in enumerate(to) if x>1])
