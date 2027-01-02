import sys,wave;from common import *
class wavfile:
    @staticmethod
    def read(f):
        w=wave.open(f);return w.getframerate(),np.frombuffer(w.readframes(w.getnframes()),np.int16)
from concurrent.futures import ProcessPoolExecutor
R='data/';test=set(open(R+'testing_list.txt').read().split());val=set(open(R+'validation_list.txt').read().split())
words=sorted(d for d in os.listdir(R) if os.path.isdir(R+d) and not d.startswith('_'))
def one(w):
    out=[]
    for f in sorted(os.listdir(R+w)):
        k=w+'/'+f;s='test' if k in test else 'val' if k in val else 'train';r,x=wavfile.read(R+k);y=trim(x.astype(np.float32)/32768)
        if y is not None:out.append((s,f.split('_')[0],y.astype(np.float16)))
    return w,out
if __name__=='__main__':
    D={'train':{},'val':{},'test':{}}
    with ProcessPoolExecutor(4) as e:
        for w,o in e.map(one,words):
            for s in D:D[s][w]=[(p,y) for q,p,y in o if q==s]
    import pickle
    bg=[wavfile.read(f)[1].astype(np.float32)/32768 for f in sorted(glob.glob(R+'_background_noise_/*.wav'))]
    pickle.dump((D,bg),open('clips.pkl','wb'))
    for s in D:print(s,{w:len(v) for w,v in D[s].items() if w in('one','two','four','off','no','go')},sum(map(len,D[s].values())),'speakers',len({p for v in D[s].values() for p,_ in v}))
