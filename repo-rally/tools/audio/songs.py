"""The Repo Rally score. Times and lengths are in beats from the top of the loop.

Every song is a loop with two buses: BASE always plays, HEAT is faded in by the game as the
chase escalates. A track is dict(name, bus, inst, notes, fx, lufs, pan) and a note is
(beat, midi key, length, velocity).
"""
import random

R = random.Random(11)
OFF = 54 / 96  # swung position of the off-sixteenth inside an eighth (0.5 is straight)


def grid(pattern, key, bar, vel=None, swing=.5, length=.2, step=.25):
    """Drum-machine rows: X accent, x hit, o soft, . ghost, - rest."""
    v = dict(X=122, x=104, o=78, **{'.': 46}) if vel is None else vel
    out = []
    for i, c in enumerate(pattern.replace(' ', '')):
        if c != '-':
            late = (swing - .5) * 2 * step if i % 2 else 0
            out.append((bar * 4 + i * step + late, key, length, v[c]))
    return out


def human(notes, ms, bpm, dv=6, seed=0):
    r = random.Random(seed)
    b = ms / 1000 * bpm / 60
    return [(max(0, t + r.uniform(-b, b)) if t > .01 else t, k, d, max(1, min(127, int(v + r.uniform(-dv, dv)))))
            for t, k, d, v in notes]


def easy_payments():
    """Cruising: laid-back boom bap. 88 BPM, 16 bars, C major / A minor with ninths."""
    bpm, sw = 88, .6
    kick, snare, hats, bass, keys, vibes, gtr, scratch = ([] for _ in range(8))
    for b in range(16):
        last = b % 8 == 7
        kick += grid(['X------x--X-----', 'X-x----x--X--o--', 'X------x--X-----', 'X-x----x--Xo-x--'][b % 4], 36, b, swing=sw)
        snare += grid('----X--.-.--X--.' if not last else '----X--.-.--X-ox', 38, b, swing=sw)
        hats += grid('x-o-x-oox-o-x-o-' if b % 2 == 0 else 'x-o-x-o-x-oox---', 42, b, swing=sw)
        if b % 2:
            hats += grid('--------------x-', 46, b, swing=sw, length=.4)
    A = [([57, 60, 64, 67], 29), ([55, 59, 62, 66], 28), ([53, 57, 60, 64], 38), ([55, 59, 62, 64], 28)]
    A7 = ([55, 61, 65, 72], 33)
    B = [([57, 60, 64, 67], 29), ([53, 57, 59, 64], 31), ([55, 59, 60, 64], 33), ([54, 57, 60, 64], 38)]
    for b in range(16):
        ch, root = (A if b % 8 < 4 or b >= 12 else B)[b % 4]
        turn = b % 4 == 3 and (b % 8 < 4 or b >= 12)
        for i, k in enumerate(ch):
            keys.append((b * 4 + .012 * i, k, 1.9 if turn else 2.3, 84 + 4 * (i == 3)))
        ch2, root2 = A7 if turn else (ch, root)
        for i, k in enumerate(ch2):
            keys.append((b * 4 + (2 if turn else 2.5 + (sw - .5) / 2) + .012 * i, k, 1.8 if turn else 1.1, 70))
        nxt = [29, 28, 38, 28, 29, 31, 33, 38][(b + 1) % 8] if b % 8 != 7 else 29
        bass += [(b * 4, root, 1.4, 108), (b * 4 + 1.75 + .05, root + 12 if root < 34 else root - 2, .2, 74),
                 (b * 4 + (2 if turn else 2.5), root2, 1.0, 100), (b * 4 + 3.5, nxt + (1 if nxt < 38 else -1), .42, 82)]
    v = {4: [(.5, 76, .4), (1, 79, .7), (1.8, 81, .2), (2, 79, .5), (2.5, 76, 1.3)],
         5: [(.5, 74, .4), (1, 78, .7), (1.8, 79, .2), (2, 78, .4), (2.5, 74, 1.3)],
         6: [(.5, 72, .4), (1, 76, .7), (1.8, 77, .2), (2, 76, .4), (2.5, 72, .5), (3, 69, .9)],
         7: [(0, 71, .7), (1, 74, .4), (1.5, 78, .4), (2, 76, 1.6)],
         12: [(.5, 84, .3), (1, 83, .3), (1.5, 79, .9), (3, 76, .5)],
         13: [(.5, 83, .3), (1, 78, .3), (1.5, 74, 1.2)],
         14: [(0, 77, .4), (.5, 76, .4), (1, 72, .4), (1.5, 69, 1), (3, 72, .3), (3.5, 74, .3)],
         15: [(0, 76, 1.2), (2, 73, .8), (3, 72, .4), (3.5, 69, .5)]}
    for b, ph in v.items():
        vibes += [(b * 4 + t, k, d, 88) for t, k, d in ph]
    g = {8: [(1.5, 64, .4), (2, 67, .4), (2.5, 69, .8)], 9: [(1.5, 67, .4), (2, 64, .4), (2.5, 62, 1.2)],
         10: [(.5, 60, .4), (1, 64, .4), (1.5, 67, .3), (2, 71, .5), (2.5, 69, 1.2)],
         11: [(.5, 66, .4), (1, 69, .4), (1.5, 72, .9), (3, 71, .3), (3.5, 69, .4)]}
    for b, ph in g.items():
        gtr += [(b * 4 + t, k, d, 92) for t, k, d in ph]
    scratch += [(7 * 4 + 3, 60, .25, 100), (7 * 4 + 3.5, 64, .25, 90), (15 * 4 + 2.5, 60, .25, 100), (15 * 4 + 3, 57, .25, 88), (15 * 4 + 3.3, 64, .3, 104)]
    warm = [('sat', 35), ('comp', -14, 3)]
    return dict(name='easy-payments', bpm=bpm, bars=16, buses=dict(BASE=[('comp', -8, 2), ('lowpass', 14000), ('sat', 15), ('limit', -1)]), tracks=[
        dict(name='Kick', bus='BASE', inst='kick_boom', notes=human(kick, 3, bpm, seed=1), fx=warm, lufs=-22),
        dict(name='Snare', bus='BASE', inst='snare_boom', notes=human(snare, 5, bpm, seed=2), fx=warm + [('verb', .14, 30)], lufs=-19.5),
        dict(name='Hats', bus='BASE', inst='hats_std', notes=human(hats, 5, bpm, 9, seed=3), fx=[('highpass', 400)], lufs=-26, pan=.2),
        dict(name='Bass', bus='BASE', inst='bass_finger', notes=human(bass, 5, bpm, seed=4), fx=[('comp', -16, 4), ('sat', 45), ('lowpass', 1600)], lufs=-20.5),
        dict(name='Electric piano left', bus='BASE', inst='rhodes', notes=human(keys, 6, bpm, seed=5), fx=[('sat', 45), ('chorus',), ('highpass', 170), ('verb', .16, 45)], lufs=-22.5, pan=-.65),
        dict(name='Electric piano right', bus='BASE', inst='rhodes', detune=7, notes=human(keys, 9, bpm, seed=15), fx=[('sat', 45), ('chorus',), ('highpass', 170), ('verb', .16, 45)], lufs=-22.5, pan=.65),
        dict(name='Vibes', bus='BASE', inst='vibes', notes=human(vibes, 9, bpm, seed=6), fx=[('delay', 3, .28, .3), ('verb', .25, 60)], lufs=-23.5, pan=.3),
        dict(name='Jazz guitar', bus='BASE', inst='guitar_jazz', notes=human(gtr, 9, bpm, seed=7), fx=[('amp', 'Fender Deluxe - Tweed Champ', -14), ('delay', 3, .22, .25), ('verb', .2, 50)], lufs=-23.5, pan=-.35),
        dict(name='Scratch', bus='BASE', inst='scratch', notes=scratch, fx=[('highpass', 350), ('delay', 2, .2, .2)], lufs=-28, pan=-.3),
        dict(name='Vinyl', bus='BASE', inst='vinyl', notes=[(0, 60, 64, 100)], fx=[], lufs=-40),
    ])


def past_due():
    """Pursuit A: driving rock. 152 BPM, 32 bars, E minor."""
    bpm = 152
    kick, snare, hats, cym, toms, bass, gtr, lead, organ, tamb, rise = ([] for _ in range(11))
    P5 = lambda r: [r, r + 7, r + 12]

    def riff(b, alt):
        """Palm-muted eighths on low E with accented fifths. (beat, root, length, muted)"""
        a = [(0, 40, .45, 1), (.5, 40, .45, 1), (1, 43, .48, 0), (1.5, 40, .45, 1), (2, 40, .45, 1), (2.5, 45, .48, 0), (3, 43, .48, 0), (3.5, 38, .48, 0)]
        c = [(0, 40, 1.4, 0), (1.5, 40, .45, 1), (2, 40, .45, 1), (2.5, 46, .48, 0), (3, 45, .48, 0), (3.5, 43, .48, 0)]
        d = [(0, 40, .45, 1), (.5, 40, .45, 1), (1, 43, .48, 0), (1.5, 45, .98, 0), (2.5, 47, .48, 0), (3, 50, .48, 0), (3.5, 47, .48, 0)]
        return [(b * 4 + t, r, l, m) for t, r, l, m in (a if alt == 0 else c if alt == 1 else d)]

    chorus = [48, 43, 50, 45, 48, 43, 47, 47]
    for b in range(32):
        sec, i = b // 8, b % 8
        part = []
        if sec in (0, 2):
            part = riff(b, [0, 1, 0, 2][i % 4])
        elif sec == 1:
            r = chorus[i]
            part = [(b * 4, r, 1.45, 0), (b * 4 + 1.5, r, .9, 0), (b * 4 + 2.5, r, .45, 0), (b * 4 + 3, r, .9, 0)]
        else:                                     # breakdown, then a build back to the top
            if i < 4:
                part = [(b * 4, [40, 40, 36, 38][i] + (12 if i > 1 else 0), 3.6, 0)]
            else:
                part = [(b * 4 + t / 2, [40, 40, 43, 45][i - 4], .45, 1) for t in range(8)]
        for t, r, l, m in part:
            gtr += [(t, k, l, 1 if m else 2) for k in (P5(r) if not m else [r, r + 7])]
        # bass doubles the guitars an octave down, always in eighths
        for e in range(8):
            t = b * 4 + e / 2
            r = next((p[1] for p in reversed(part) if p[0] <= t + .01), 40)
            if sec == 3 and i < 4 and e:
                continue
            bass.append((t, r - 12, 3.4 if sec == 3 and i < 4 else .46, 116 if e % 2 == 0 else 98))
        # drums
        if sec == 3 and i < 4:                    # half time
            kick += grid('X-----x---X-----', 36, b)
            snare += grid('--------X-------', 38, b)
            hats += grid('X---x---X---x---', 51, b, length=1)
        elif sec == 3:
            kick += grid('X---X---X---X---', 36, b)
            snare += grid(['----x-------x---', '----x-------x-x-', 'o-o-x-o-o-o-x-o-', 'ooxoxoxxxxxxXXXX'][i - 4], 38, b)
            hats += grid('X-x-X-x-X-x-X-x-', 42, b)
        else:
            kick += grid(['X--x--x-X-x-----', 'X-----x-X--x--x-'][b % 2] if sec != 1 else 'X-x---x-X-x---x-', 36, b)
            fill = i == 7
            snare += grid('----X-------X---' if not fill else '----X---X-xxXXXX', 38, b)
            hats += grid('X-o-X-o-X-o-X-o-', 51 if sec == 1 else 42, b, length=.6 if sec == 1 else .2)
            if fill:
                toms += [(b * 4 + 2, 50, .3, 110), (b * 4 + 2.25, 50, .3, 100), (b * 4 + 2.75, 47, .3, 112), (b * 4 + 3.25, 43, .4, 118)]
        if i == 0 or (sec == 1 and i == 4):
            cym.append((b * 4, 49, 3, 120))
        if sec == 1 or (sec == 3 and i < 4 and i % 2 == 0):
            cym.append((b * 4, 57, 2.5, 92))
        tamb += grid('x-ox' * 4 if sec != 3 or i > 3 else 'x---' * 4, 54, b)
    lick = {0: [(0, 71, .5), (.5, 74, .5), (1, 76, 1.4), (2.5, 74, .5), (3, 71, .9)], 1: [(0, 69, .5), (.5, 71, 1), (1.5, 67, .5), (2, 64, 1.9)],
            2: [(0, 71, .5), (.5, 74, .5), (1, 76, .9), (2, 79, .9), (3, 78, .5), (3.5, 76, .5)], 3: [(0, 74, 1.4), (1.5, 76, .5), (2, 71, 1.9)],
            4: [(0, 71, .5), (.5, 74, .5), (1, 76, 1.4), (2.5, 79, .5), (3, 81, .9)], 5: [(0, 83, 1.4), (1.5, 81, .5), (2, 79, .9), (3, 76, .9)],
            6: [(0, 74, .5), (.5, 76, .5), (1, 74, .5), (1.5, 71, .5), (2, 69, .5), (2.5, 71, .5), (3, 67, .5), (3.5, 69, .5)], 7: [(0, 71, 1.9), (2, 66, .9), (3, 69, .9)]}
    chor = {0: [(0, 79, 1.9), (2, 76, 1.4), (3.5, 78, .5)], 1: [(0, 79, .9), (1, 78, .9), (2, 74, 1.9)], 2: [(0, 78, 1.9), (2, 81, 1.4), (3.5, 79, .5)],
            3: [(0, 76, 2.9), (3, 74, .5), (3.5, 76, .5)], 4: [(0, 79, 1.9), (2, 83, 1.9)], 5: [(0, 81, .9), (1, 79, .9), (2, 78, .9), (3, 74, .9)],
            6: [(0, 78, 1.4), (1.5, 76, .5), (2, 75, 1.9)], 7: [(t / 4, k, .25) for t, k in enumerate([71, 74, 76, 78, 79, 78, 76, 74, 76, 78, 79, 81, 83, 81, 79, 78])]}
    run = [76, 79, 83, 79]
    for i in range(8):
        lead += [(i * 4 + t, k - 12, d, 100) for t, k, d in (lick[i] if i >= 4 else [])]
        lead += [((8 + i) * 4 + t, k, d, 110) for t, k, d in chor[i]]
        lead += [((16 + i) * 4 + t, k, d, 110) for t, k, d in lick[i]]
        if i >= 4:
            lead += [((24 + i) * 4 + t / 4, run[t % 4] + [0, 0, 0, 2][i - 4], .24, 88 + 4 * i) for t in range(16)]
        for k in [(52, 59, 64, 67), (52, 59, 64, 69)][i // 4]:
            organ += [(i * 4, k, 3.95, 90), ((16 + i) * 4, k, 3.95, 96)]
        r = chorus[i]
        for k in (r + 12, r + 19, r + 24, r + 24 + (3 if r in (45,) else 4)):
            organ.append(((8 + i) * 4, k, 3.95, 100))
    rise.append((28 * 4, 60, 16, 110))
    crunch = lambda model, gain: [('highpass', 110), ('drive', gain, 4), ('amp', model, -14), ('highpass', 95), ('lowpass', 6800), ('comp', -14, 2)]
    return dict(name='past-due', bpm=bpm, bars=32,
                buses=dict(BASE=[('comp', -9, 2.5), ('limit', -1)], HEAT=[('comp', -9, 2), ('limit', -1)]), tracks=[
        dict(name='Kick', bus='BASE', inst='kick_rock', notes=human(kick, 2, bpm, seed=1), fx=[('comp', -14, 4)], lufs=-19),
        dict(name='Snare', bus='BASE', inst='snare_rock', notes=human(snare, 3, bpm, seed=2), fx=[('comp', -14, 4), ('verb', .16, 35)], lufs=-19),
        dict(name='Hats and ride', bus='BASE', inst='hats_std', notes=human(hats, 3, bpm, seed=3), fx=[('highpass', 350)], lufs=-25.5, pan=.25),
        dict(name='Cymbals', bus='BASE', inst='cymbals', notes=cym, fx=[('highpass', 250)], lufs=-24, pan=-.2),
        dict(name='Toms', bus='BASE', inst='toms', notes=toms, fx=[('comp', -14, 3), ('verb', .14, 35)], lufs=-27),
        dict(name='Bass', bus='BASE', inst='bass_pick', notes=human(bass, 3, bpm, seed=4), fx=[('comp', -18, 5), ('drive', 12, 3), ('lowpass', 3200)], lufs=-19),
        dict(name='Guitar left', bus='BASE', inst='guitar_power', notes=human(gtr, 5, bpm, 0, seed=5), fx=crunch('Marshall JCM800 - Marshall Stock 70', 32), lufs=-20, pan=-.85),
        dict(name='Guitar right', bus='BASE', inst='guitar_power', detune=5, notes=human(gtr, 6, bpm, 0, seed=6), fx=crunch('Marshall JTM45 - Matchless Chieftain', 30), lufs=-20, pan=.85),
        dict(name='Lead guitar', bus='HEAT', inst='guitar_lead', notes=human(lead, 6, bpm, seed=7), fx=[('highpass', 180), ('drive', 34, 3), ('amp', 'Dumble Overdrive Special - Tweed Deluxe', -14), ('lowpass', 6500), ('delay', 3, .22, .28), ('verb', .14, 45)], lufs=-21),
        dict(name='Organ', bus='HEAT', inst='organ', notes=organ, fx=[('drive', 10, 2), ('chorus',), ('highpass', 200)], lufs=-25, pan=-.2),
        dict(name='Tambourine', bus='HEAT', inst='tamb', notes=human(tamb, 4, bpm, seed=8), fx=[('highpass', 1500)], lufs=-29, pan=.35),
        dict(name='Riser', bus='HEAT', inst='riser16', notes=rise, fx=[], lufs=-25),
    ])


def repo_crew():
    """Pursuit B: hard hip hop with a rock riff. 98 BPM, 20 bars, D minor, low D guitars."""
    bpm, sw = 98, .53
    kick, snare, clap, hats, cym, sub, gtr, strings, brass, hroll, scratch, bell = ([] for _ in range(12))
    P5 = lambda r: [r, r + 7, r + 12]
    s = .25
    r1 = [(0, 38, 2.6, 0), (3, 38, .8, 1), (4, 41, 1.7, 0), (6, 38, .8, 1), (7, 43, .9, 0), (8, 44, .9, 0), (9, 43, .9, 0), (10, 41, 1.7, 0), (12, 38, 1.7, 1), (14, 36, .9, 0), (15, 38, .9, 1)]
    r2 = [(0, 38, 2.6, 0), (3, 38, .8, 1), (4, 41, 1.7, 0), (6, 38, .8, 1), (7, 43, .9, 0), (8, 41, 1.7, 0), (10, 38, 1.7, 1), (12, 45, 1.8, 0), (14, 44, 1.8, 0)]
    hook = [46, 48, 50, 50, 46, 48, 45, 45]
    for b in range(20):
        sec = 'riff' if b < 8 else 'verse' if b < 12 else 'hook'
        i = b % 4
        if sec == 'riff':
            for st, r, l, m in (r1 if b % 2 == 0 else r2):
                gtr += [(b * 4 + st * s, k, l * s, 1 if m else 2) for k in ([r] if m else [r, r + 7] if r > 40 else P5(r))]
            sub += [(b * 4, 26, 1.5, 118), (b * 4 + 1.75, 31, .5, 100), (b * 4 + 2.5, 29 if b % 2 == 0 else 26, 1.2, 112)]
        elif sec == 'verse':
            if i == 3:
                gtr += [(b * 4 + 2 + t * s, 38, s * .9, 1) for t in range(8)]
            sub += [(b * 4, [26, 26, 22, 24][i], 2.3, 122), (b * 4 + 2.5, [26, 29, 22, 24][i], 1.2, 108)]
        else:
            r = hook[b - 12]
            gtr += [(b * 4 + t, k, d, 2) for t, d in ((0, 1.4), (1.5, .9), (2.5, .45), (3, .9)) for k in P5(r - 12 if r > 47 else r)]
            sub += [(b * 4, r - 24, 1.4, 120), (b * 4 + 1.5, r - 24, .9, 105), (b * 4 + 2.5, r - 24, 1.3, 112)]
        kick += grid({'riff': ['X--x------X--x--', 'X--x---x--X-----'], 'verse': ['X-----x---X-----', 'X--x------Xx----'], 'hook': ['X--x--x---X--x--', 'X--x--x---X-x---']}[sec][b % 2], 36, b, swing=sw)
        snare += grid('----X-------X---' if b % 4 != 3 else '----X-----o-X-xX', 40, b, swing=sw)
        clap += grid('----X-------X---', 39, b, swing=sw)
        hats += grid('X-o-x-o-X-o-x-o-', 42, b, swing=sw)
        if b % 2:
            hats += grid('--------------x-', 46, b, swing=sw, length=.4)
        if b in (0, 4, 12, 16):
            cym.append((b * 4, 49, 3, 122))
        # HEAT: trap hat rolls, staccato strings, brass stabs, scratches
        roll = {0: [(2.5, 3, .5)], 1: [(1.5, 4, .5), (3.5, 6, .5)], 2: [(.5, 3, .5), (2.5, 4, .5)], 3: [(3, 8, 1)]}[i]
        hroll += grid('x-xxx-xxx-xxx-xx', 42, b, vel=dict(x=84))
        for t, n, w in roll:
            hroll += [(b * 4 + t + w * j / n, 42, .05, 60 + int(50 * j / n)) for j in range(n)]
        root = {'riff': [38, 38, 38, 41], 'verse': [38, 38, 34, 36], 'hook': None}[sec]
        rt = root[i] if root else hook[b - 12] - 12
        fig = [0, 12, 15, 12, 19, 12, 15, 12, 0, 12, 15, 12, 20, 19, 15, 12] if rt not in (34, 36, 41) else [0, 12, 16, 12, 19, 12, 16, 12, 0, 12, 16, 12, 21, 19, 16, 12]
        strings += [(b * 4 + st * s, rt + 24 + f - (12 if rt + f > 56 else 0), .2, 112 if st % 4 == 0 else 88) for st, f in enumerate(fig)]
        if sec == 'riff' and b % 2 == 1:
            brass += [(b * 4 + t, k, d, 116) for t, d in ((3, .3), (3.5, .35)) for k in (57, 62, 65, 69)]
        if sec == 'hook':
            r = hook[b - 12] + (12 if hook[b - 12] < 48 else 0)
            th = 4 if hook[b - 12] in (46, 48) else 3 if hook[b - 12] == 50 else 4
            brass += [(b * 4 + t, k, d, 118) for t, d in ((0, .9), (1.5, .45), (2.5, .9)) for k in (r, r + th, r + 7, r + 12)]
            bell += [(b * 4 + t, k, .9, 96) for t, k in zip((0, .75, 1.5, 2.5, 3.25), [r + 24, r + 19, r + 24 + (th - 12) + 12, r + 19, r + 12 + th])]
        if i == 3:
            scratch += [(b * 4 + 2, 60, .25, 104), (b * 4 + 2.5, 64, .2, 92), (b * 4 + 2.75, 57, .2, 92), (b * 4 + 3.25, 62, .3, 108)]
    crunch = lambda model, gain: [('highpass', 95), ('drive', gain, 4), ('amp', model, -14), ('highpass', 80), ('lowpass', 6200), ('comp', -14, 2)]
    return dict(name='repo-crew', bpm=bpm, bars=20,
                buses=dict(BASE=[('comp', -9, 2.5), ('limit', -1)], HEAT=[('comp', -9, 2), ('limit', -1)]), tracks=[
        dict(name='Kick', bus='BASE', inst='kick_trap', notes=kick, fx=[('sat', 40), ('comp', -14, 4)], lufs=-19.5),
        dict(name='Snare', bus='BASE', inst='snare_trap', notes=human(snare, 2, bpm, seed=2), fx=[('comp', -14, 4), ('verb', .14, 40)], lufs=-18),
        dict(name='Clap', bus='BASE', inst='clap', notes=human(clap, 4, bpm, seed=3), fx=[('verb', .2, 45)], lufs=-23),
        dict(name='Hats', bus='BASE', inst='hats_808', notes=human(hats, 2, bpm, seed=4), fx=[('highpass', 500)], lufs=-26, pan=.2),
        dict(name='Cymbals', bus='BASE', inst='cymbals', notes=cym, fx=[('highpass', 250)], lufs=-25.5),
        dict(name='808 bass', bus='BASE', inst='sub808', notes=[(t, k + 12 if k < 24 else k, d, v) for t, k, d, v in sub], fx=[('drive', 12, 2), ('comp', -16, 4), ('lowpass', 3000)], lufs=-22),
        dict(name='Guitar left', bus='BASE', inst='guitar_power', notes=human(gtr, 5, bpm, 0, seed=5), fx=crunch('Marshall JCM800 - Matchless Chieftain', 34), lufs=-19.5, pan=-.8),
        dict(name='Guitar right', bus='BASE', inst='guitar_power', detune=5, notes=human(gtr, 6, bpm, 0, seed=6), fx=crunch('Marshall JCM800 - Marshall Stock 70', 32), lufs=-19.5, pan=.8),
        dict(name='Strings', bus='HEAT', inst='strings', notes=human(strings, 4, bpm, seed=7), fx=[('highpass', 180), ('verb', .16, 55)], lufs=-22, pan=-.2),
        dict(name='Brass', bus='HEAT', inst='brass', notes=human(brass, 6, bpm, seed=8), fx=[('drive', 6, 2), ('verb', .16, 50)], lufs=-22, pan=.15),
        dict(name='Hat rolls', bus='HEAT', inst='hats_808', notes=hroll, fx=[('highpass', 700)], lufs=-27, pan=-.3),
        dict(name='Bells', bus='HEAT', inst='bells', notes=human(bell, 5, bpm, seed=9), fx=[('delay', 3, .25, .3), ('verb', .25, 60)], lufs=-28, pan=.3),
        dict(name='Scratch', bus='HEAT', inst='scratch', notes=scratch, fx=[('highpass', 300), ('delay', 2, .15, .2)], lufs=-27, pan=.1),
    ])


SONGS = [easy_payments, past_due, repo_crew]


def effects():
    """One-shots and musical stingers, each in its own slot. 120 BPM, so a beat is half a second.

    slots: name -> (start beat, beats, loudest short-term level the slice is trimmed to, dB)
    """
    slots, hits, t = {}, {k: [] for k in ('Impacts', 'Air', 'Bits', 'Radio')}, 0
    for track, name, beats, level in (
            ('Impacts', 'crash', 6, -11), ('Impacts', 'wreck', 8, -9), ('Impacts', 'smash', 5, -12), ('Impacts', 'bump', 4, -14),
            ('Air', 'whoosh', 4, -17), ('Air', 'nitro', 5, -13), ('Air', 'pop', 5, -13), ('Bits', 'coin', 4, -20),
            ('Radio', 'radioOn', 2, -22), ('Radio', 'radioOff', 2, -23), ('Bits', 'alert', 3, -16)):
        slots[name] = (t, beats, level)
        hits[track].append((t, name))
        t += beats
    P5 = lambda r: [r, r + 7, r + 12]
    gtr, brass, low, cym, kick, keys = ([] for _ in range(6))
    slots['spotted'] = (t, 6, -14)                 # two hard stabs: they've seen you
    for o, d in ((0, .35), (.75, 1.1)):
        brass += [(t + o, k, d, 120) for k in (50, 57, 62, 65, 69)]
        gtr += [(t + o, k, d, 2) for k in P5(38)]
        low.append((t + o, 26, d, 120)); kick.append((t + o, 36, .2, 120))
    cym.append((t + .75, 49, 3, 110))
    t += 6
    slots['busted'] = (t, 9, -13)                  # sinking power chords, then it all lands
    for i, r in enumerate((40, 39, 38, 37)):
        d = .42 if i < 3 else 3.6
        gtr += [(t + i * .5, k, d, 2) for k in P5(r)]
        brass += [(t + i * .5, k, min(d, 2.4), 112) for k in (r + 12, r + 15, r + 18)]
        low.append((t + i * .5, r - 12, min(d, 2), 118)); kick.append((t + i * .5, 36, .2, 120))
    cym.append((t + 1.5, 49, 4, 122))
    t += 9
    slots['escaped'] = (t, 9, -14)                 # IV - V - I, into the cruise track's key
    for o, d, ch, r in ((0, .5, (53, 57, 60, 65), 29), (.75, .5, (55, 59, 62, 67), 31), (1.5, 2.6, (52, 60, 64, 67, 72, 74), 24 + 12)):
        brass += [(t + o, k, d, 116) for k in ch]
        keys += [(t + o, k + 12, d + .6, 104) for k in ch]
        low.append((t + o, r, d, 112)); kick.append((t + o, 36, .2, 112))
    cym.append((t + 1.5, 49, 4, 112))
    t += 9
    crunch = [('highpass', 100), ('drive', 32, 4), ('amp', 'Marshall JCM800 - Marshall Stock 70', -14), ('lowpass', 6800), ('comp', -14, 2)]
    fx = lambda n: [(b, 60 + i, .5, 127) for i, (b, _) in enumerate(hits[n])]
    names = lambda n: [x for _, x in hits[n]]
    return dict(name='effects', bpm=120, beats=t, slots=slots, buses=dict(ALL=[('limit', -1)]), tracks=[
        dict(name='Impacts', bus='ALL', inst='fx', sounds=names('Impacts'), notes=fx('Impacts'), fx=[('drive', 6, 3), ('comp', -12, 3), ('verb', .13, 40)], lufs=-14),
        dict(name='Air', bus='ALL', inst='fx', sounds=names('Air'), notes=fx('Air'), fx=[('comp', -14, 3), ('verb', .1, 35)], lufs=-16),
        dict(name='Bits', bus='ALL', inst='fx', sounds=names('Bits'), notes=fx('Bits'), fx=[('verb', .08, 25)], lufs=-20),
        dict(name='Radio', bus='ALL', inst='fx', sounds=names('Radio'), notes=fx('Radio'), fx=[('drive', 10, 2), ('highpass', 600), ('lowpass', 3600)], lufs=-22),
        dict(name='Guitar', bus='ALL', inst='guitar_power', notes=gtr, fx=crunch, lufs=-17),
        dict(name='Brass', bus='ALL', inst='brass', notes=brass, fx=[('drive', 6, 2), ('verb', .2, 55)], lufs=-17),
        dict(name='Electric piano', bus='ALL', inst='rhodes', notes=keys, fx=[('chorus',), ('verb', .2, 50)], lufs=-20),
        dict(name='808 bass', bus='ALL', inst='sub808', notes=low, fx=[('drive', 9, 2), ('comp', -16, 4)], lufs=-19),
        dict(name='Kick', bus='ALL', inst='kick_rock', notes=kick, fx=[('comp', -14, 4)], lufs=-20),
        dict(name='Cymbals', bus='ALL', inst='cymbals', notes=cym, fx=[('highpass', 250)], lufs=-23),
    ])
