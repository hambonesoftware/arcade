"""Samples for the Repo Rally REAPER sessions.

Pitched and drum samples are rendered from a General MIDI soundfont (GeneralUser GS by
S. Christian Collins, whose license allows use in music and software). The 808 sub, vinyl
crackle, riser, impacts and other effects are synthesized here.
"""
import struct
import numpy as np
from scipy.signal import butter, sosfilt, lfilter

SR = 44100
rng = np.random.default_rng(7)


class SoundFont:
    def __init__(self, path):
        self.d = d = open(path, 'rb').read()
        chunks, i = {}, 12
        while i < len(d):
            size, typ = struct.unpack('<I', d[i+4:i+8])[0], d[i+8:i+12]
            j = i + 12
            while typ != b'INFO' and j < i + 8 + size:
                n = struct.unpack('<I', d[j+4:j+8])[0]
                chunks[d[j:j+4].decode()] = (j + 8, n)
                j += 8 + n + (n & 1)
            i += 8 + size + (size & 1)
        self.smpl = chunks['smpl'][0]

        def rows(key, fmt, size):
            o, n = chunks[key]
            return [struct.unpack(fmt, d[x:x+size]) for x in range(o, o + n, size)]
        self.phdr = rows('phdr', '<20sHHHIII', 38)
        self.pbag, self.pgen = rows('pbag', '<HH', 4), rows('pgen', '<HH', 4)
        self.inst = rows('inst', '<20sH', 22)
        self.ibag, self.igen = rows('ibag', '<HH', 4), rows('igen', '<HH', 4)
        self.shdr = rows('shdr', '<20sIIIIIBbHH', 46)

    def _zones(self, first, last, bag, gen, end):
        base, out = {}, []
        for z in range(first, last):
            g = {k: v for k, v in gen[bag[z][0]:bag[z+1][0]]}
            if end in g:
                out.append({**base, **g})
            else:
                base = g
        return out

    def layers(self, bank, prog, key, vel):
        p = next(i for i, h in enumerate(self.phdr) if h[2] == bank and h[1] == prog)
        inside = lambda g, k, v: (g.get(k, 127 << 8) & 255) <= v <= (g.get(k, 127 << 8) >> 8)
        for pz in self._zones(self.phdr[p][3], self.phdr[p+1][3], self.pbag, self.pgen, 41):
            if not (inside(pz, 43, key) and inside(pz, 44, vel)):
                continue
            n = pz[41]
            for iz in self._zones(self.inst[n][1], self.inst[n+1][1], self.ibag, self.igen, 53):
                if inside(iz, 43, key) and inside(iz, 44, vel):
                    yield pz, iz, self.shdr[iz[53]]

    def note(self, bank, prog, key, vel=100, dur=1.0, release=.12):
        """One note as mono float audio, with the soundfont's looping, envelope and filter."""
        n = int(SR * (dur + release))
        out = np.zeros(n)
        s16 = lambda v: v - 65536 if v > 32767 else v
        for pz, iz, h in self.layers(bank, prog, key, vel):
            g = lambda k, dflt=0: s16(iz.get(k, dflt)) + (s16(pz[k]) if k in pz else 0)
            start = h[1] + g(0) + 32768 * g(4)
            end = h[2] + g(1) + 32768 * g(12)
            ls, le = h[3] + g(2) + 32768 * g(45), h[4] + g(3) + 32768 * g(50)
            raw = np.frombuffer(self.d, '<i2', end - start + 8, self.smpl + 2 * start) / 32768
            root = iz.get(58, h[6]) if iz.get(58, 255) < 128 else h[6]
            cents = (key - root) * iz.get(56, 100) + 100 * g(51) + g(52) + h[7]
            step = h[5] / SR * 2 ** (cents / 1200)
            pos = np.arange(n) * step
            if g(54) & 1 and le - ls > 8:
                a, b = ls - start, le - start
                pos = np.where(pos >= b, a + (pos - a) % (b - a), pos)
            i0 = np.minimum(pos.astype(int), len(raw) - 2)
            x = raw[i0] + (raw[i0 + 1] - raw[i0]) * (pos - i0)
            x[pos >= len(raw) - 2] = 0
            # volume envelope: linear attack, hold, decay in dB
            sec = lambda k: 2 ** (g(k, -12000 + 65536) / 1200)
            t = np.arange(n) / SR - sec(33)
            at, hold, dec, sus = sec(34), sec(35), sec(36), min(100, max(0, g(37)) / 10)
            db = -np.clip((t - at - hold) / max(dec, .001) * 100, 0, sus)
            env = np.clip(t / max(at, 1e-3), 0, 1) * 10 ** (db / 20)
            env *= np.exp(-np.maximum(0, np.arange(n) / SR - dur) * 6.9 / max(.02, release))
            fc = 8.176 * 2 ** (g(8, 13500) / 1200)
            fc *= .55 + .45 * vel / 127
            if fc < 15000:
                x = sosfilt(butter(2, max(80, fc) / (SR / 2), output='sos'), x)
            out += x * env * 10 ** (-max(0, g(48)) * .4 / 200)
        return out


def norm(x, peak=.85):
    return x / max(1e-9, np.abs(x).max()) * peak


def fade(x, a=.002, b=.02):
    n, m = int(a * SR), int(b * SR)
    x = x.copy()
    x[:n] *= np.linspace(0, 1, n)
    x[-m:] *= np.linspace(1, 0, m)
    return x


def band(x, lo=None, hi=None, order=2):
    if lo:
        x = sosfilt(butter(order, lo / (SR / 2), 'high', output='sos'), x)
    if hi:
        x = sosfilt(butter(order, hi / (SR / 2), output='sos'), x)
    return x


def noise(sec):
    return rng.standard_normal(int(sec * SR))


def T(sec):
    return np.arange(int(sec * SR)) / SR


def sub808(key=26, dur=1.6):
    t = T(dur)
    f = 440 * 2 ** ((key - 69) / 12)
    ph = 2 * np.pi * np.cumsum(f * (1 + 2.6 * np.exp(-t / .018))) / SR
    x = np.tanh(2.2 * np.sin(ph) * np.exp(-t / (dur * .42)))
    return fade(x + .25 * band(noise(dur), 2500) * np.exp(-t / .004), .001, .08)


def vinyl(sec):
    x = band(noise(sec), 700, 5500) * .012
    for _ in range(int(sec * 9)):
        i = rng.integers(0, len(x) - 300)
        n = rng.integers(20, 130)
        x[i:i+n] += rng.choice([-1, 1]) * rng.uniform(.05, .5) ** 2 * np.exp(-np.arange(n) / (n / 5))
    return x


def riser(sec):
    t = T(sec)
    out, st = np.zeros(len(t)), None
    x = noise(sec)
    for i in range(0, len(x), 1024):
        fc = 300 * (9000 / 300) ** (i / len(x))
        sos = butter(2, [fc * .7 / (SR / 2), min(.95, fc * 1.4 / (SR / 2))], 'band', output='sos')
        st = np.zeros((sos.shape[0], 2)) if st is None else st
        out[i:i+1024], st = sosfilt(sos, x[i:i+1024], zi=st)
    return fade(out * (t / sec) ** 2, .01, .01)


def metal(sec, base, partials=14, decay=.35):
    """A struck sheet of metal: inharmonic partials, the high ones dying first."""
    t, x = T(sec), 0
    for k in range(partials):
        f = base * (1 + k * rng.uniform(.52, .77)) * rng.uniform(.97, 1.03)
        x = x + rng.uniform(.4, 1) * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / (decay / (1 + k * .22)))
    return x / partials


def debris(sec, density, lo, hi, decay):
    """Scattered bits landing: short resonant clicks thinning out."""
    x = np.zeros(int(sec * SR))
    for _ in range(density):
        i = int(min(sec * .92, rng.exponential(decay)) * SR)
        f, n = rng.uniform(lo, hi), int(rng.uniform(.01, .05) * SR)
        n = min(n, len(x) - i)
        t = np.arange(n) / SR
        x[i:i+n] += rng.uniform(.1, .5) * np.sin(2 * np.pi * f * t) * np.exp(-t / (n / SR / 5)) * np.exp(-i / SR / (decay * 1.6))
    return x


def thump(sec=.5, f0=140, f1=42):
    t = T(sec)
    return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / .03)) / SR) * np.exp(-t / (sec * .3))


def burst(sec, tau, lo=None, hi=None):
    return band(noise(sec), lo, hi) * np.exp(-T(sec) / tau) * .4


def pad(*parts):
    n = max(len(p) for p in parts)
    return sum(np.pad(p, (0, n - len(p))) for p in parts)


def effects():
    """The one-shots, before REAPER compresses, drives and reverberates them."""
    fx = {}
    fx['crash'] = pad(thump(.6, 170, 45) * 1.1, burst(.9, .09, 180, 7000) * 1.3, metal(1.1, 310, 16, .3) * .9,
                      debris(1.3, 60, 1800, 7500, .28) * .7)
    fx['wreck'] = pad(thump(.9, 190, 34) * 1.4, burst(1.4, .2, 90, 5200) * 1.6, metal(1.9, 190, 20, .55) * 1.1,
                      np.pad(metal(1.2, 420, 14, .3), (int(.16 * SR), 0)) * .7, debris(2.2, 150, 1500, 8500, .55) * .8)
    fx['smash'] = pad(thump(.25, 260, 90) * .8, burst(.5, .05, 350, 6000) * 1.2, debris(.9, 70, 350, 1900, .2) * 1.3)
    fx['bump'] = pad(thump(.35, 150, 55), burst(.3, .035, 200, 3000) * .8, metal(.4, 260, 8, .09) * .5)
    t = T(.62)
    fx['whoosh'] = band(noise(.62), 350, 4200) * np.exp(-((t - .22) / .1) ** 2) * .5
    t = T(1.1)
    fx['nitro'] = pad(burst(1.1, .3, 500, 9000) * 1.1, thump(.5, 95, 38) * 1.2,
                      np.sin(2 * np.pi * np.cumsum(500 + 2600 * (1 - np.exp(-t / .25))) / SR) * np.exp(-t / .3) * .12)
    hiss = np.zeros(int(1.3 * SR)); hiss[int(.03 * SR):] = burst(1.27, .42, 2500, 10000) * .55
    fx['pop'] = pad(thump(.2, 420, 70) * 1.3, burst(.12, .012, 300) * 2, hiss)
    t = T(.55)
    ring = lambda f, d: np.sin(2 * np.pi * f * t) * np.exp(-t / d)
    fx['coin'] = pad((ring(1318.5, .05) + .3 * ring(2637, .04)) * .6,
                     np.pad((ring(1975.5, .16) + .3 * ring(3951, .08)) * .7, (int(.075 * SR), 0)))
    t = T(.13)
    fx['radioOn'] = fade(band(noise(.13), 900, 3400) * .35 + np.sin(2 * np.pi * 1180 * t) * (t > .05) * .25, .003, .01)
    t = T(.2)
    fx['radioOff'] = fade(band(noise(.2), 900, 3400) * .45 * np.exp(-t / .08), .003, .02)
    t = T(.5)
    fx['alert'] = fade(sum(np.sign(np.sin(2 * np.pi * f * t)) * .16 * (((t - o) % .25 < .11) & (t >= o))
                           for f, o in ((880, 0), (1174.7, .125))), .002, .02)
    return {k: norm(fade(v, .0005, .04)) for k, v in fx.items()}
