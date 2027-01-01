import numpy as np, os, glob, hashlib
SR=16000;HOP=256;WIN=512;NFFT=1024;B=32;NOM=1.
# 16 ms hop, 32 ms window; the game does the same in Hz and seconds whatever the phone's own rate
mel=lambda f:2595*np.log10(1+f/700);imel=lambda m:700*(10**(m/2595)-1)
def bank(sr=SR,nfft=NFFT):
    e=imel(np.linspace(mel(90),mel(7000),B+2))*nfft/sr;k=np.arange(nfft//2+1);F=np.zeros((B,nfft//2+1),np.float32)
    for b in range(B):
        w=np.clip(np.minimum((k-e[b])/(e[b+1]-e[b]),(e[b+2]-k)/(e[b+2]-e[b+1])),0,None);F[b]=w/max(w.sum(),1e-6)
    return F
def trim(x):
    h=160;n=len(x)//h
    if n<20:return None
    e=10*np.log10((x[:n*h].reshape(n,h)**2).mean(1)+1e-9);e=np.convolve(e,np.ones(3)/3,'same');p=int(e.argmax());th=max(e[p]-24,np.percentile(e,10)+6)
    a=b=p;gap=0
    while a>0 and gap<5:
        a-=1;gap=gap+1 if e[a]<th else 0
    a+=gap;gap=0
    while b<n-1 and gap<7:
        b+=1;gap=gap+1 if e[b]<th else 0
    b-=gap
    if e[p]<-45 or (b-a)<10 or e[p]-np.percentile(e,10)<9:return None
    y=x[max(0,a-1)*h:(b+2)*h].copy();return y/(np.sqrt((y**2).mean())+1e-6)*.08
