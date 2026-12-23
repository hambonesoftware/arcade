"""Compose, mix and export Repo Rally's music and sound effects through REAPER.

    python make.py --soundfont GeneralUser-GS.sf2 --out <session folder> [--only past-due ...]

For each song this renders the samples it needs, has REAPER build a session (samplers, amps,
compressors, buses) and render stems, sets the faders to the loudness targets in songs.py,
renders again, and cuts seamless MP3 loops into ../../assets/audio. The sessions stay in
--out as ordinary .rpp files to open and tweak.
"""
import argparse, json, math, subprocess, sys, time, warnings
from pathlib import Path
import numpy as np
from scipy.io import wavfile
import instruments as I
from songs import SONGS, effects

warnings.filterwarnings('ignore', category=wavfile.WavFileWarning)   # REAPER's extra WAV chunks

HERE = Path(__file__).resolve().parent
SR = I.SR
AMPS = ['Dumble Overdrive Special - Tweed Deluxe', 'Fender Bassman - Fender Bassman', 'Fender Bassman - Tweed Champ',
        'Fender Deluxe - Marshall Stock 70', 'Fender Deluxe - Tweed Champ', 'Marshall JCM800 - Marshall Stock 70',
        'Marshall JCM800 - Matchless Chieftain', 'Marshall JTM45 - Blackface Deluxe', 'Marshall JTM45 - Matchless Chieftain',
        'Mesa Boogie Clean - Blackface Twin', 'Mesa Boogie Clean - Matchless Chieftain', 'Vox AC30 Non Top Boost - Vox AC30']


def vibrato(x, cents=16, hz=5.4, after=.32):
    t = np.arange(len(x)) / SR
    pos = np.arange(len(x)) + np.cumsum(cents / 1731 * np.sin(2 * np.pi * hz * t) * np.clip((t - after) / .3, 0, 1))
    return np.interp(pos, np.arange(len(x)), x)


def zones(sf, inst, keys, bpm, sounds=None):
    """[(key, vel lo, vel hi, audio, soft gain, release ms or None for one-shots)]"""
    N = I.norm
    n = sf.note
    drum = lambda kit, k, d=2.5, v=120: n(128, kit, k, v, d)
    std = {42: 42, 46: 46, 51: 51}
    make = {
        'kick_boom': lambda k: N(I.pad(N(drum(0, 36)), .45 * N(drum(25, 36)))),
        'snare_boom': lambda k: N(I.pad(N(drum(0, 38)), .3 * N(drum(25, 39)))),
        'kick_rock': lambda k: N(I.pad(N(drum(16, 36)), .16 * N(I.burst(.05, .006, 2500)))),
        'snare_rock': lambda k: N(I.pad(N(drum(16, 38)), .35 * N(drum(8, 38)))),
        'kick_trap': lambda k: N(I.pad(N(drum(25, 36)), .5 * N(I.thump(.35, 190, 50)))),
        'snare_trap': lambda k: N(I.pad(N(drum(25, 40)), .4 * N(drum(16, 38)))),
        'clap': lambda k: N(drum(25, 39)), 'tamb': lambda k: N(drum(0, 54)),
        'hats_std': lambda k: N(drum(0, std[k], 3)), 'hats_808': lambda k: N(drum(25, k)),
        'cymbals': lambda k: N(drum(16, 49, 4) if k == 49 else np.interp(np.arange(0, 4 * SR, 1.12), np.arange(int(SR * 4.12)), drum(16, 49, 4))),
        'toms': lambda k: N(drum(16, k)),
        'bass_finger': lambda k: N(n(0, 33, k, 100, 3)), 'bass_pick': lambda k: N(n(0, 34, k, 112, 3)),
        'rhodes': lambda k: N(n(0, 4, k, 92, 4)), 'vibes': lambda k: N(n(0, 11, k, 90, 3)),
        'guitar_jazz': lambda k: N(n(0, 26, k, 95, 3)), 'guitar_lead': lambda k: N(vibrato(n(0, 27, k, 112, 3))),
        'organ': lambda k: N(n(0, 18, k, 100, 3)), 'brass': lambda k: N(n(0, 61, k, 118, 1.5)),
        'bells': lambda k: N(n(0, 9, k, 100, 2)), 'scratch': lambda k: N(n(4, 124, k, 120, .4)),
        'strings': lambda k: N(I.pad(N(n(0, 48, k, 118, .7)[int(.07 * SR):]), .8 * N(n(0, 45, k, 110, .5)))),
        'sub808': lambda k: N(I.sub808(k)), 'vinyl': lambda k: I.vinyl(64 * 60 / bpm), 'riser16': lambda k: N(I.riser(16 * 60 / bpm)),
    }
    held = dict(bass_finger=60, bass_pick=45, rhodes=180, vibes=350, guitar_jazz=90, guitar_lead=60, organ=60, brass=70, strings=90, sub808=70)
    if inst == 'fx':
        lib = I.effects()
        return [(60 + i, 1, 127, lib[name], 1, None) for i, name in enumerate(sounds)]
    out = []
    for k in sorted(keys):
        if inst == 'guitar_power':
            out.append((k, 1, 1, N(n(0, 28, k, 122, .55)), 1, 40))
            out.append((k, 2, 127, N(n(0, 27, k, 114, 4)), 1, 45))
        else:
            out.append((k, 1, 127, make[inst](k), .12, held.get(inst)))
    return out


def lua(v):
    if isinstance(v, dict):
        return '{' + ','.join('%s=%s' % (k, lua(x)) for k, x in v.items()) + '}'
    if isinstance(v, (list, tuple)):
        return '{' + ','.join(map(lua, v)) + '}'
    if isinstance(v, (str, Path)):
        return json.dumps(str(v).replace('\\', '/'))
    return 'nil' if v is None else 'true' if v is True else 'false' if v is False else repr(round(float(v), 6)) if isinstance(v, (float, np.floating)) else str(v)


def reaper(exe, cfg, work, song):
    work.mkdir(parents=True, exist_ok=True)
    for f in [work / 'done', work / 'log.txt', *work.glob('*.wav')]:   # leftovers would raise an overwrite prompt
        f.unlink(missing_ok=True)
    script = work / 'session.lua'
    script.write_text('SONG=' + lua(song) + '\n' + (HERE / 'build.lua').read_text(encoding='utf-8'), encoding='utf-8')
    p = subprocess.Popen([exe, '-cfgfile', str(cfg), '-newinst', '-nosplash', str(script)])
    t = time.time()
    while not (work / 'done').exists():
        time.sleep(.5)
        if time.time() - t > 180 or p.poll() is not None:
            break
    ok = (work / 'done').exists()
    if p.poll() is None:
        p.kill()                       # the session is already saved; this is our own instance
        p.wait()
    log = (work / 'log.txt').read_text() if (work / 'log.txt').exists() else ''
    for line in log.splitlines():
        if 'WARN' in line:
            print('   ', line)
    if not ok:
        sys.exit('REAPER did not finish %s:\n%s' % (work, log))
    return time.time() - t


def read(path):
    sr, x = wavfile.read(path)
    x = x.astype(np.float64) / (2 ** 31 if x.dtype == np.int32 else 32768 if x.dtype == np.int16 else 1)
    assert sr == SR, path
    return x if x.ndim == 2 else np.repeat(x[:, None], 2, 1)


def lufs(x):
    """Integrated loudness, ITU-R BS.1770 with gating."""
    from scipy.signal import bilinear, lfilter
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]
    b2, a2 = [1, -2, 1], [1, -1.99004745483398, .99007225036621]
    y = lfilter(b2, a2, lfilter(b1, a1, x, axis=0), axis=0) ** 2
    w, h = int(.4 * SR), int(.1 * SR)
    c = np.vstack([[0, 0], np.cumsum(y, 0)])
    z = ((c[w:][::h] - c[:-w][::h]) / w).sum(1)
    z = z[z > 10 ** (-69.309 / 10)]
    if not len(z):
        return -99
    z = z[z > z.mean() * .1]
    return -.691 + 10 * math.log10(z.mean())


def loop(x, n, pre):
    """Cut one pass of the loop and blend the seam with what really came before it."""
    a = x[pre:pre + n].copy()
    f = int(.03 * SR)
    w = np.linspace(0, 1, f)[:, None]
    a[-f:] = a[-f:] * (1 - w) + x[pre - f:pre] * w
    return a


def encode(x, path, kbps, rate=SR):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp.wav')
    wavfile.write(tmp, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(tmp), '-ar', str(rate), '-c:a', 'libmp3lame', '-b:a', '%dk' % kbps, '-map_metadata', '-1', str(path)], check=True)
    tmp.unlink()


def write(path, x):
    wavfile.write(path, SR, (np.clip(x, -1, 1) * 32767).astype(np.int16))


def session(a, sf, song, spec):
    """Two REAPER runs: measure every track, set the faders, render the real mix."""
    out = a.out / song['name']
    sdir = out / 'samples'
    sdir.mkdir(parents=True, exist_ok=True)
    print('==', song['name'])
    tracks = {}
    for t in song['tracks']:
        zs, cents = [], t.get('detune', 0)
        for k, lo, hi, x, soft, rel in zones(sf, t['inst'], {q[1] for q in t['notes']}, song['bpm'], t.get('sounds')):
            if cents:
                x = np.interp(np.arange(0, len(x) - 1, 2 ** (cents / 1200)), np.arange(len(x)), x)
            stem = 'fx-' + t['sounds'][k - 60] if t['inst'] == 'fx' else '%s-%d' % (t['inst'], k)
            p = sdir / (stem + ('-mute' if hi == 1 else '') + ('-b' if cents else '') + '.wav')
            write(p, x)
            zs.append(dict(key=k, vlo=lo, vhi=hi, file=p, soft=float(soft), hold=rel is not None, release=float(rel or 1)))
        fx = [[f[0], AMPS.index(f[1]), f[2]] if f[0] == 'amp' else list(f) for f in t['fx']]
        tracks[t['name']] = dict(name=t['name'], vol=1.0, pan=float(t.get('pan', 0)), zones=zs, notes=spec['notes'](t), fx=fx)

    def run():
        buses = [dict(name=b, fx=fx, tracks=[tracks[t['name']] for t in song['tracks'] if t['bus'] == b]) for b, fx in song['buses'].items()]
        return reaper(a.reaper, a.cfg, out / 'stems', {
            'name': song['name'], 'bpm': song['bpm'], 'beats': spec['beats'], 'work': out / 'stems', 'rpp': out / (song['name'] + '.rpp'),
            '["from"]': spec['start'], '["to"]': spec['end'], 'buses': buses, 'regions': spec.get('regions')})
    took = run()
    for t in song['tracks']:
        got = lufs(read(out / 'stems' / (t['name'] + '.wav')))
        tracks[t['name']]['vol'] = float(np.clip(10 ** ((t['lufs'] - got) / 20), .01, 4))
        print('     %-20s %6.1f LUFS -> fader %+5.1f dB' % (t['name'], got, 20 * math.log10(tracks[t['name']]['vol'])))
    print('   rendered twice in %.0fs' % (took + run()))
    return out


def make_song(a, sf, song, meta):
    name, bpm, beats = song['name'], song['bpm'], song['bars'] * 4
    sec, pre = 60 / bpm, .25
    # play the loop twice plus a bar, so the second pass carries the first one's tails
    twice = lambda t: [[q[0] + r * beats, q[1], q[2], q[3]] for r in range(3) for q in t['notes'] if q[0] + r * beats < 2 * beats + 4]
    out = session(a, sf, song, dict(notes=twice, beats=2 * beats + 4, start=beats * sec - pre, end=2 * beats * sec + .1))
    n = round(beats * sec * SR)
    cut = {b: loop(read(out / 'stems' / (b + '.wav')), n, int(round(pre * SR))) for b in song['buses']}
    target = dict(BASE=-15, HEAT=-18.5)
    cut = {b: x * 10 ** ((target[b] - lufs(x)) / 20) for b, x in cut.items()}
    full = sum(cut.values())
    print('   full mix %.1f LUFS, peak %.2f' % (lufs(full), np.abs(full).max()))
    lead, tail = int(.15 * SR), int(.35 * SR)
    for b, x in cut.items():
        # The file runs past both ends of the loop, so any decoder delay still lands inside it.
        encode(np.vstack([x[-lead:], x, x[:tail]]), a.assets / ('%s-%s.mp3' % (name, b.lower())), 112)
        write(out / ('%s-%s.wav' % (name, b.lower())), x)
    write(out / (name + '-full.wav'), full / max(1, np.abs(full).max()))
    meta['songs'][name] = dict(bpm=bpm, bars=song['bars'], length=n / SR, lead=lead / SR, stems=[b.lower() for b in cut])


def make_effects(a, sf, meta):
    song = effects()
    beat = 60 / song['bpm']
    regions = [[n, s * beat, (s + b) * beat] for n, (s, b, _) in song['slots'].items()]
    out = session(a, sf, song, dict(notes=lambda t: [list(q) for q in t['notes']], beats=song['beats'], start=0.0, end=song['beats'] * beat, regions=regions))
    x = read(out / 'stems' / 'ALL.wav')
    parts, at, table, gap = [np.zeros((int(.1 * SR), 2))], .1, {}, .12
    for name, (s, b, level) in song['slots'].items():
        y = x[int(s * beat * SR):int((s + b) * beat * SR) - 200]
        env = np.sqrt(np.convolve((y ** 2).mean(1), np.ones(2205) / 2205, 'same'))
        y = y[:np.nonzero(env > env.max() * .006)[0][-1] + 1] * 10 ** (level / 20) / env.max()
        y = np.clip(I.fade(y[:, 0], .0005, .05)[:, None] * [[1, 0]] + I.fade(y[:, 1], .0005, .05)[:, None] * [[0, 1]], -.98, .98)
        table[name] = [round(at, 4), round(len(y) / SR, 4)]
        parts += [y, np.zeros((int(gap * SR), 2))]
        at += len(y) / SR + int(gap * SR) / SR
        print('     %-9s %.2fs peak %.2f' % (name, len(y) / SR, np.abs(y).max()))
    encode(np.vstack(parts), a.assets / 'effects.mp3', 112)
    write(out / 'effects.wav', np.vstack(parts))
    meta['effects'] = table


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--soundfont', required=True)
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--reaper', default=r'C:\Program Files\REAPER (x64)\reaper.exe')
    p.add_argument('--cfg', type=Path, required=True, help='reaper.ini of a separate config folder, so your own settings stay as they are')
    p.add_argument('--only', nargs='*')
    a = p.parse_args()
    a.assets = HERE.parent.parent / 'assets' / 'audio'
    a.assets.mkdir(parents=True, exist_ok=True)
    f = a.assets / 'audio.json'
    meta = json.loads(f.read_text()) if f.exists() else dict(songs={}, effects={})
    sf = I.SoundFont(a.soundfont)
    for make in SONGS:
        song = make()
        if not a.only or song['name'] in a.only:
            make_song(a, sf, song, meta)
            f.write_text(json.dumps(meta, indent=1) + '\n')
    if not a.only or 'effects' in a.only:
        make_effects(a, sf, meta)
        f.write_text(json.dumps(meta, indent=1) + '\n')


if __name__ == '__main__':
    main()
