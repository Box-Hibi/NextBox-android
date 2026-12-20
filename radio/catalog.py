"""Build a static, HTTPS-only directory. Never open user-contributed URLs here."""
import collections, datetime, io, json, math, random, re, unicodedata, urllib.parse, urllib.request, zipfile
from pathlib import Path

def get(url):
    req=urllib.request.Request(url,headers={'User-Agent':'Nextbox-Radio/0.3 (+https://github.com/Box-Hibi/NyxBox)'})
    with urllib.request.urlopen(req, timeout=50) as response:
        return response.read(145000000)

def hosts():
    try:
        names=[x['name'] for x in json.loads(get('https://all.api.radio-browser.info/json/servers'))]
        names=[h for h in names if re.fullmatch(r'[a-z0-9]+\.api\.radio-browser\.info',h)]
        random.shuffle(names)
    except Exception:
        names=[]
    return list(dict.fromkeys(names+['de1.api.radio-browser.info','at1.api.radio-browser.info','fi1.api.radio-browser.info']))

def directory():
    for server in hosts():
        try:
            rows=json.loads(get('https://'+server+'/json/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=100000'))
            if len(rows)>20000:return rows
        except Exception as err: print('Retry',type(err).__name__)
    raise RuntimeError('No usable directory')

def clean(s,n=65):
    return ' '.join(re.sub(r'[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]', ' ', str(s or '')).split())[:n].strip()
def norm(s):
    return ''.join(x for x in unicodedata.normalize('NFD',s.casefold()) if x.isalnum())
def url(s):
    try:
        if not s or len(s)>380 or re.search(r'[\x00-\x20<>\\@"\x7f]|[?&](?:token|key|secret|password|auth|sig|access_token|expires|signature)=',s,re.I):return ''
        p=urllib.parse.urlsplit(s)
        if p.scheme!='https' or not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,}',p.hostname or ''):return ''
        if p.hostname.endswith(('.local','.internal','.localhost','.invalid','.test','.lan','.nip.io','.sslip.io','.home','.arpa')):return ''
        if p.port and p.port<1024 and p.port!=443:return ''
        return p.netloc+p.path+('?' + p.query if p.query else '')
    except Exception:return ''

# GeoNames CC BY 4.0. Nearest city in the stated country, within 28 km.
coords=collections.defaultdict(list)
anchors={}
with zipfile.ZipFile(io.BytesIO(get('https://download.geonames.org/export/dump/cities15000.zip'))) as z:
    for line in z.read('cities15000.txt').decode().splitlines():
        f=line.split('\t'); a,b=float(f[4]),float(f[5]);cc=f[8]
        info=[clean(f[1]),round(a,3),round(b,3),f[17]]
        coords[cc,math.floor(a),math.floor(b)].append(info)
        score=(f[7]=='PPLC',int(f[14]))
        if cc not in anchors or score>anchors[cc][0]: anchors[cc]=(score,info)
for cc,a,b in [('VA',41.9,12.45),('MC',43.73,7.42),('SM',43.94,12.45),('LI',47.14,9.52),('AD',42.5,1.52),('AI',18.22,-63.05),('AG',17.12,-61.85),('DM',15.3,-61.38),('KN',17.3,-62.73),('TV',-8.52,179.2),('CK',-21.2,-159.8),('NR',-.52,166.93),('NU',-19.06,-169.92),('MS',16.74,-62.2),('VG',18.42,-64.62),('BL',17.9,-62.85),('PM',46.78,-56.18),('VC',13.16,-61.22),('FK',-51.7,-57.85),('PW',7.5,134.6),('AX',60.1,19.94),('GD',12.05,-61.75),('GG',49.46,-2.54),('NF',-29.05,167.96),('SH',-15.92,-5.72),('TC',21.45,-71.14),('WF',-13.28,-176.17),('XK',42.66,21.16)]:
    anchors.setdefault(cc,(0,['',a,b,'']))
def place(r,cc):
    a,b=r.get('geo_lat'),r.get('geo_long')
    if isinstance(a,(int,float)) and isinstance(b,(int,float)) and -90<=a<=90 and -180<=b<=180 and (a or b):
        ck=math.cos(math.radians(a)); d=.252**2; match=None
        for i in range(math.floor(a)-1,math.floor(a)+2):
            for j in range(math.floor(b)-1,math.floor(b)+2):
                for item in coords.get((cc,i,j),()):
                    dd=(a-item[1])**2+((b-item[2])*ck)**2
                    if dd<d: match=item;d=dd
        if match:return [cc]+match
    return [cc,'',anchors[cc][1][1],anchors[cc][1][2],'']

base=Path('Nextbox-Radio.html').read_text()
seed=json.JSONDecoder().raw_decode(base.split('const stations=')[1])[0]
seen={s[7].rstrip('/') for s in seed}; names=set()
places=[]; idx={}; tracks=[]; summary=collections.Counter()
for r in directory():
    cc=r.get('countrycode','')
    if cc not in anchors or r.get('hls') or not r.get('lastcheckok') or str(r.get('codec')).upper() not in ['MP3','AAC','AAC+','OGG','OPUS','VORBIS']:continue
    stream=url(r.get('url')) or url(r.get('url_resolved'))
    name=clean(r.get('name'))
    if len(name)<2 or not stream or stream.rstrip('/') in seen or re.search(r'\.(m3u8?|pls|asx)($|\?)',stream,re.I):continue
    loc=place(r,cc)
    key=(cc,norm(re.sub(r'\b\d{2,3}\s*kbps\b','',name,flags=re.I)))
    if not key[1] or key in names:continue
    names.add(key);seen.add(stream.rstrip('/'))
    k=tuple(loc)
    if k not in idx:idx[k]=len(places);places.append(loc)
    tags=clean(' · '.join(dict.fromkeys(x.strip() for x in (r.get('tags') or '').split(',') if x.strip() and len(x)<25)),40)
    tracks.append([idx[k],name,tags,stream,url(r.get('homepage')),clean(r.get('language'),24),clean(r.get('state'),36)])
    summary[cc]+=1
assert len(tracks)>10000 and len(summary)>125
data=dict(date=str(datetime.date.today()),places=places,tracks=tracks)
Path('radio/catalog.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
print('RADIO',len(tracks),'paises',len(summary),'ciudades',sum(bool(p[1]) for p in places),'Ecuador',summary['EC'],'web',sum(bool(t[4]) for t in tracks),'bytes',Path('radio/catalog.json').stat().st_size)
print('RADIO',[(p[1],p[0]) for p in places if p[0]=='EC'][:30])
