from common import *
def stretch(x,k,rng):  # say it faster without changing the voice
    w=400;h=200;n=int(len(x)/k)
    if n<w*2 or abs(k-1)<.04:return x
    win=np.hanning(w).astype(np.float32);out=np.zeros(n+w,np.float32);nrm=np.full(n+w,1e-3,np.float32);prev=None
    for o in range(0,n-h,h):
        i=int(o*k)
        if i+w+80>=len(x):break
        if prev is not None:
            t=x[prev+h:prev+h+w]
            if len(t)==w:
                c=x[max(0,i-80):i+80+w];i=max(0,i-80)+int(np.correlate(c,t,'valid').argmax())
        out[o:o+w]+=x[i:i+w]*win;nrm[o:o+w]+=win;prev=i
    return out[:n]/nrm[:n]
def pitch(x,k):
    n=int(len(x)/k);return np.interp(np.arange(n)*k,np.arange(len(x)),x).astype(np.float32)
def room(x,rng):
    t=rng.uniform(.08,.5);n=int(t*SR);h=rng.standard_normal(n).astype(np.float32)*np.exp(-6.9*np.arange(n)/n)*rng.uniform(.01,.07);h[:rng.integers(20,160)]=0;h[0]=1
    m=len(x)+n;f=np.fft.rfft(x,m)*np.fft.rfft(h,m);return np.fft.irfft(f,m)[:len(x)].astype(np.float32)
def eq(x,rng):  # every phone microphone colours the sound
    f=np.fft.rfft(x);k=np.fft.rfftfreq(len(x),1/SR);p=np.interp(np.log2(k+50),np.log2([50,200,600,1800,5000,8050]),rng.normal(0,3.5,6));return np.fft.irfft(f*10**(p/20),len(x)).astype(np.float32)
class Maker:
    def __init__(s,D,bg,seed):
        s.D=D;s.bg=bg;s.rng=np.random.default_rng(seed);s.by={w:{} for w in D}
        for w,v in D.items():
            for p,y in v:s.by[w].setdefault(p,[]).append(y)
        s.ids={w:sorted(s.by[w]) for w in D};s.other=[w for w in D if w not in('one','two')]
    def voice(s,w,who=None):
        ids=s.ids[w];who=who or ids[s.rng.integers(len(ids))];return who,s.by[w][who]
    def track(s,w,secs,rate=None,start=None,who=None,gain=1.,stop=None):
        r=s.rng;who,c=s.voice(w,who);n=int(secs*SR);y=np.zeros(n+SR*2,np.float32);ev=[];rate=rate or r.uniform(1.6,5.2);k=r.uniform(.86,1.32);t=start if start is not None else r.uniform(0,.8)
        if start==None and r.random()<.25:t+=r.uniform(0,2)
        while t<(stop or secs)-.15:
            x=c[r.integers(len(c))].astype(np.float32);x=pitch(x,k*r.uniform(.95,1.07));per=1/rate*r.uniform(.85,1.18);d=len(x)/SR
            if d>per*1.02:x=stretch(x,min(2.1,d/(per*1.0)),r)
            m=int(per*SR*r.uniform(1.0,1.12))
            if len(x)>m:x=x[:m].copy();q=min(320,m//4);x[-q:]*=np.linspace(1,0,q)
            a=int(t*SR);y[a:a+len(x)]+=x*gain*10**(r.normal(0,1.5)/20);ev.append((t,min(.13,len(x)/SR*.5)));t+=per
        return y[:n],ev,who
    def noise(s,n,db):
        r=s.rng
        if r.random()<.7:b=s.bg[r.integers(len(s.bg))];a=r.integers(len(b)-n);z=b[a:a+n].copy()
        else:z=r.standard_normal(n).astype(np.float32);z=np.cumsum(z)*.05+z*r.uniform(0,1);z-=z.mean()
        return z/(z.std()+1e-6)*.08*10**(db/20)
    def finish(s,parts,db=None):
        r=s.rng;y=sum(room(p,r) if r.random()<.75 else p for p in parts);y=eq(y,r);y=y+s.noise(len(y),db if db is not None else r.uniform(-45,-8))
        if r.random()<.25:k=r.uniform(.15,.5);y=np.tanh(y/k)*k   # shouting too close
        return y
    def train(s,secs=4.):
        r=s.rng;n=int(secs*SR);L=[[],[]];P=[];g=10**(r.uniform(-7,7,2)/20);kind=r.random()
        use=[kind<.62,kind<.42 or .62<=kind<.82]
        for i,w in enumerate(('one','two')):
            if use[i]:y,ev,_=s.track(w,secs,gain=g[i]);P.append(y);L[i]=ev
        if r.random()<(.3 if any(use) else .95):
            w=s.other[r.integers(len(s.other))];y,_,_=s.track(w,secs,rate=r.uniform(.8,4.5),gain=10**(r.uniform(-9,5)/20));P.append(y)
            if r.random()<.3:y,_,_=s.track(s.other[r.integers(len(s.other))],secs,rate=r.uniform(.8,3),gain=10**(r.uniform(-9,3)/20));P.append(y)
        if not P:P=[np.zeros(n,np.float32)]
        return s.finish(P)*10**(r.uniform(-12,8)/20),L
