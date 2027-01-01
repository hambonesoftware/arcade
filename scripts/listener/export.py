import sys,pickle,json,base64;from common import *;from feat import feats
p=pickle.load(open(sys.argv[1],'rb'));parts=[];data=b''
for k,a in [('a',p['a']),('ab',p['ab'])]+[(g+n,p[g][n]) for g in('g1','g2') for n in('w','u','b')]+[('o',p['o']),('ob',p['ob'])]:
    a=np.asarray(a,np.float32);a=a if a.ndim==2 else a[None]
    s=np.abs(a).max(0)/127+1e-9;q=np.clip(np.round(a/s),-127,127).astype(np.int8) # one scale per output
    parts.append([k,a.shape[0],a.shape[1]]);data+=s.astype(np.float32).tobytes()+q.tobytes();data+=b'\0'*(-len(data)%4)
open(sys.argv[2],'w').write("// Learned by training, not written by hand. See README.md for how it was made.\nexport const SHAPE="+json.dumps(parts)+";\nexport const DATA='"+base64.b64encode(data).decode()+"';\n");print(len(data),'bytes')
