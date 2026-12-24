# 第一步：把一個月的原始檔整理成平日（一到五）每小時平均起訖
import datetime,collections,json,sys
s=collections.Counter(); days=set(); wk={}; st=[]; seen=set(); tot=collections.Counter()
with open(sys.argv[1],encoding='utf-8-sig',newline='') as f:
    next(f)
    for l in f:
        d,h,a,b,v=l.rstrip().split(',')
        w=wk.get(d)
        if w is None: w=wk[d]=datetime.date.fromisoformat(d).weekday()<5
        if a not in seen: seen.add(a); st.append(a)
        if v=='0': continue
        tot[(d)]+=int(v)
        if w: s[(h,a,b)]+=int(v)
n=sum(wk.values())
json.dump({'days':n,'stations':st,'tot':tot,'od':[[h,a,b,v/n] for (h,a,b),v in s.items()]},open('agg.json','w',encoding='utf-8'),ensure_ascii=False)
print(n,len(st),' '.join(st)); print(dict(tot))
hr=collections.Counter()
for (h,a,b),v in s.items(): hr[h]+=v/n
print({k:round(v) for k,v in sorted(hr.items())})
