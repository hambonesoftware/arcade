from common import *
_F=bank();_W=(.5-.5*np.cos(2*np.pi*np.arange(WIN)/WIN)).astype(np.float32)
def feats(y):  # frame t covers samples t*HOP .. t*HOP+WIN
    n=(len(y)-WIN)//HOP+1;fr=np.lib.stride_tricks.sliding_window_view(y,WIN)[::HOP][:n]*_W;p=np.abs(np.fft.rfft(fr,NFFT))**2/_W.sum()**2;return np.log10(p@_F.T+1e-9).astype(np.float32)
