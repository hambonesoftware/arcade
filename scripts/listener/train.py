import sys,time,pickle,multiprocessing as mp;from scene import *;from feat import feats
SECS=4.
def target(L,T):
    y=np.zeros((T,2),np.float32)
    for i,ev in enumerate(L):
        for t,d in ev:
            k=((t+d)*SR-WIN)/HOP+1
            for j in range(int(k)-1,int(k)+5):
                if 0<=j<T:y[j,i]=max(y[j,i],np.clip(1.6-abs(j-k-1)*.5,0,1))
    return y
def work(seed,q,bs):
    D,bg=pickle.load(open('clips.pkl','rb'));m=Maker(D['train'],bg[:-1],seed)
    while 1:
        S=[m.train(SECS) for _ in range(bs)];X=np.stack([feats(y) for y,_ in S]);q.put((X.astype(np.float16),np.stack([target(L,X.shape[1]) for _,L in S])))
if __name__=='__main__':
    secs=float(sys.argv[1]);out=sys.argv[2];q=mp.Queue(20);ps=[mp.Process(target=work,args=(int(time.time())%99999*10+i,q,64),daemon=True) for i in range(3)];[p.start() for p in ps]
    import jax,jax.numpy as jnp
    H=72;A=64
    def init(k):
        ks=jax.random.split(k,8);g=lambda k,a,b:jax.random.normal(k,(a,b))*(1/np.sqrt(a));o=lambda k:jnp.linalg.qr(jax.random.normal(k,(H,H)))[0]
        gru=lambda a,k1,k2,k3:dict(w=g(k1,a,3*H),u=jnp.concatenate([o(k2)*.5,o(k3)*.5,o(k2)],1),b=jnp.zeros(3*H).at[:H].set(-1.))
        return dict(a=g(ks[0],B*2,A)*1.4,ab=jnp.zeros(A),g1=gru(A,ks[1],ks[2],ks[3]),g2=gru(H,ks[4],ks[5],ks[6]),o=g(ks[7],H,2),ob=jnp.full(2,-2.))
    def gru(p,x):  # z update, r reset (after the product, as in the game)
        wx=x@p['w']+p['b']
        def f(h,w):
            u=h@p['u'];z=jax.nn.sigmoid(w[:,:H]+u[:,:H]);r=jax.nn.sigmoid(w[:,H:2*H]+u[:,H:2*H]);c=jnp.tanh(w[:,2*H:]+r*u[:,2*H:]);h=(1-z)*h+z*c;return h,h
        return jax.lax.scan(f,jnp.zeros((x.shape[0],H)),wx.swapaxes(0,1))[1].swapaxes(0,1)
    def net(p,x):
        x=(x+5)/1.5;x=jnp.concatenate([x,x-jnp.concatenate([x[:,:1],x[:,:1],x[:,:-2]],1)],-1);return gru(p['g2'],gru(p['g1'],jax.nn.relu(x@p['a']+p['ab'])))@p['o']+p['ob']
    def loss(p,x,y):
        z=net(p,x)[:,8:];y=y[:,8:];return (2.5*y*jax.nn.softplus(-z)+(1-y)*jax.nn.softplus(z)).mean()
    @jax.jit
    def step(p,m,v,x,y,lr,k):
        l,g=jax.value_and_grad(loss)(p,x,y);n=jnp.sqrt(sum((a**2).sum() for a in jax.tree.leaves(g)));g=jax.tree.map(lambda a:a*jnp.minimum(1,1/n),g)
        m=jax.tree.map(lambda a,b:.9*a+.1*b,m,g);v=jax.tree.map(lambda a,b:.999*a+.001*b*b,v,g);p=jax.tree.map(lambda q,a,b:q-lr*(a/(1-.9**k)/(jnp.sqrt(b/(1-.999**k))+1e-8)+1e-3*q),p,m,v);return p,m,v,l
    p=pickle.load(open(sys.argv[3],'rb')) if len(sys.argv)>3 else init(jax.random.PRNGKey(3));p=jax.tree.map(jnp.asarray,p);m=jax.tree.map(jnp.zeros_like,p);v=m;t0=time.time();k=0;run=[];buf=[];made=0;rng=np.random.default_rng(0)
    save=lambda:pickle.dump(jax.tree.map(np.asarray,p),open(out,'wb'))
    while time.time()-t0<secs:
        u=(time.time()-t0)/secs;lr=3e-3*min(1,k/100+.05)*(.5+.5*np.cos(np.pi*u))+2e-5;fresh=False
        if not q.empty() or len(buf)<2:buf.append(q.get());made+=1;buf=buf[-250:];fresh=True
        x,y=buf[-1 if fresh else rng.integers(len(buf))];x=x.astype(np.float32)+rng.uniform(-.35,.35,(len(x),1,1)).astype(np.float32);k+=1
        p,m,v,l=step(p,m,v,x,y,lr,k);run.append(float(l))
        if k%200==0:print(k,'scenes',made*64,f'{time.time()-t0:.0f}s loss {np.mean(run[-200:]):.4f}',flush=True);save()
    save();print('done',k,sum(a.size for a in jax.tree.leaves(p)))
