# Races by people the model has never heard. Each comes with the setup chant the old method needs, from the same two people.
import pickle,json;from scene import *
D,bg=pickle.load(open('clips.pkl','rb'));m=Maker(D['test'],bg[-1:]+bg[:1],77);r=m.rng;os.makedirs('ev',exist_ok=True);N=36;meta=[]
def put(name,y):(np.clip(y,-1,1)*32767).astype(np.int16).tofile(f'ev/{name}.raw')
for i in range(N):
    many=lambda w:[p for p in m.ids[w] if len(m.by[w][p])>=2] or m.ids[w]
    a,b=[l[r.integers(len(l))] for l in(many('one'),many('two'))];noise=[-38,-22,-14][i%3];rate=[2.2,3.2,4.2][i//3%3]
    roomy=lambda P:m.finish(P,noise)
    for w,p in(('one',a),('two',b)):y,_,_=m.track(w,3.6,rate=3,start=.3,who=p);put(f'{i}_teach_{w}',roomy([y]))
    A,ea,_=m.track('one',6,rate=rate,start=.5,who=a);C,eb,_=m.track('two',6,rate=rate*r.uniform(.8,1.25),start=.6,who=b);z=lambda ev:[t+d for t,d in ev]
    put(f'{i}_solo1',roomy([A]));put(f'{i}_solo2',roomy([C]));put(f'{i}_both',roomy([A,C]));put(f'{i}_quiet2',roomy([A,C*.4]))
    w=m.other[r.integers(len(m.other))];O,eo,_=m.track(w,6,rate=2,start=.5);put(f'{i}_other',roomy([O]))
    meta.append(dict(i=i,noise=noise,rate=rate,one=z(ea),two=z(eb),word=w,others=len(eo)))
json.dump(meta,open('ev/meta.json','w'));print(N,'races,',sum(len(x['one'])+len(x['two']) for x in meta),'words')
# a reference for checking the game's own sums against these
