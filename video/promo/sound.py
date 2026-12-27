"""Music, sound effects and voice for the promo, made from scratch with numpy (no samples, nothing to license).
120 beats a minute, so one bar is 2 seconds and every cut in index.html falls on a beat.
Run: python3 video/promo/sound.py  -> out/sound.wav, then joins it to out/motion.mp4 -> out/canvy-promo-30s.mp4
and to out/motion-tall.mp4 -> out/canvy-promo-30s-9x16.mp4"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
DIR = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(DIR, 'out'); SR = 48000; N = SR * 30; R = np.random.default_rng(7)
music, fx, voice = (np.zeros((N, 2)) for _ in range(3))
T = lambda d: np.arange(int(d * SR)) / SR
def add(bus, x, t, g=1., pan=0.):
    i = int(t * SR); x = x[:max(0, N - i)]; bus[i:i + len(x), 0] += x * g * np.sqrt((1 - pan) / 2) * 1.414; bus[i:i + len(x), 1] += x * g * np.sqrt((1 + pan) / 2) * 1.414
flt = lambda x, f, kind='low', o=2: sosfilt(butter(o, np.array(f) / (SR / 2), kind, output='sos'), x)
env = lambda n, a, d: np.minimum(np.arange(n) / SR / a, 1) * np.exp(-np.arange(n) / SR / d)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
saw = lambda f, t: sum(2 * ((f * d * t + p) % 1) - 1 for d, p in ((1, 0), (1.006, .3), (.994, .7))) / 3
def kick(): t = T(.4); return np.tanh(1.8 * np.sin(2 * np.pi * (46 * t + 26 * (1 - np.exp(-t * 28)) / 5)) * np.exp(-t * 9)) + .3 * R.standard_normal(len(t)) * np.exp(-t * 500)
def clap(): t = T(.28); n = flt(R.standard_normal(len(t)), [900, 6500], 'band'); e = sum(np.where(t >= d, np.exp(-(t - d) * (90 if d < .02 else 22)), 0) for d in (0, .011, .022)); return n * e
def hat(d=.03): t = T(d * 6); return flt(R.standard_normal(len(t)), 7500, 'high') * np.exp(-t / d)
def tick(f=2100): t = T(.05); return np.sin(2 * np.pi * f * t) * np.exp(-t * 130) + .4 * R.standard_normal(len(t)) * np.exp(-t * 700)
def boom(): t = T(1.8); return np.tanh(2 * np.sin(2 * np.pi * (34 * t + 55 * (1 - np.exp(-t * 7)) / 7)) * np.exp(-t * 2.6)) + .35 * flt(R.standard_normal(len(t)), 2500) * np.exp(-t * 6)
def whoosh(d=.45, up=True): t = T(d); x = R.standard_normal(len(t)); lo, hi = flt(x, [300, 1200], 'band'), flt(x, [1500, 8000], 'band'); k = t / d; k = k if up else 1 - k; return (lo * (1 - k) + hi * k) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 2
def riser(d): t = T(d); k = t / d; return (flt(R.standard_normal(len(t)), 3000, 'high') * .5 + .35 * saw(1, 110 * d / 2 * (2 ** (2 * k)) / np.log(4) * 1.0)) * k ** 2.4
def pop(m): t = T(.22); return np.sin(2 * np.pi * hz(m) * (t + .012 * (1 - np.exp(-t * 60)))) * np.exp(-t * 18) + .25 * np.sin(4 * np.pi * hz(m) * t) * np.exp(-t * 30)
def bell(m, d=.6): t = T(d * 2); f = hz(m); return (np.sin(2 * np.pi * f * t) + .4 * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t * 9)) * np.exp(-t / d * 3)
def click(): t = T(.03); return R.standard_normal(len(t)) * np.exp(-t * 420) + .8 * np.sin(2 * np.pi * 1300 * t) * np.exp(-t * 260)

# ---- music: Am F C G, lifted to a brighter turn at the end
PROG = {4: 'Am', 6: 'F', 8: 'Am', 10: 'F', 12: 'C', 14: 'Am', 16: 'F', 18: 'Am', 20: 'F', 22: 'C', 24: 'G', 26: 'C', 28: 'C'}
CH = {'Am': (45, [57, 60, 64, 69]), 'F': (41, [57, 60, 65, 69]), 'C': (36, [55, 60, 64, 67]), 'G': (43, [55, 59, 62, 67])}
duck = np.ones(N)
def K(t, g=.9):
    add(music, kick(), t, g); i = int(t * SR); n = min(N - i, int(.26 * SR)); duck[i:i + n] = np.minimum(duck[i:i + n], .35 + .65 * (np.arange(n) / n) ** .7)
tonal = np.zeros((N, 2))
for i in range(8): add(music, tick(2100 if i % 2 == 0 else 1600), i * .5, .5 + i * .05, -.3 if i % 2 else .3)       # the clock
for i in range(4): add(music, boom(), i, .3 + .08 * i) ; add(music, kick(), i + .22, .25 + .08 * i)                 # a heartbeat
for i in range(8): add(music, tick(2600), 3 + i / 8, .25 + i * .05)
add(music, riser(2), 2, .5)
for bar, name in PROG.items():
    root, notes = CH[name]; full = 8 <= bar < 14 or 18 <= bar < 24; light = bar in (4, 6, 14, 16)
    if bar >= 26: continue
    for i in range(16):                                                                                               # sixteenths of a bar of 2 s
        t = bar + i / 8
        if bar == 24 and t >= 25: break
        if light and i % 8 == 0 and bar != 6 or full and i % 4 == 0 or bar == 6 and i % 4 == 0 and i < 12 or bar == 24 and i % 4 == 0: K(t)
        if full and i % 8 == 4: add(music, clap(), t, .55)
        if light and i % 8 == 4: add(music, clap(), t, .28)
        if (full or bar == 6) and i % 4 == 2: add(music, hat(.05), t, .22, .2)
        if full: add(music, hat(.018), t, .10 + .05 * (i % 2), -.25)
        if not (bar == 6 and i >= 14):                                                                                # bass
            if full and i % 4 != 0 or light and i in (0, 3, 6, 10): x = saw(hz(root), T(.16)); add(tonal, flt(np.tanh(1.6 * x), 420 if full else 260) * env(len(x), .004, .1), t, .8 if full else .6)
        a = notes[[0, 2, 1, 3, 2, 1, 3, 2][i % 8]] + 12; x = saw(hz(a), T(.24)); add(tonal, flt(x, 3200 if full else 1500) * env(len(x), .003, .07), t, .30 if full else .20, .5 if i % 2 else -.5)  # arpeggio
    if full:
        for i in (0, 3, 6, 10, 12): add(tonal, flt(sum(saw(hz(n + 12), T(.3)) for n in notes) / 3, 2800) * env(int(.3 * SR), .004, .12), bar + i / 8, .34)
for i in range(16): add(music, clap(), 7 + i / 16, .06 + .025 * i)                                                    # rolls into the drops
for i in range(8): add(music, clap(), 17 + i / 8, .06 + .04 * i)
add(music, riser(1), 7, .5); add(music, riser(1.6), 16.4, .4)
for i in range(16): add(music, clap(), 24 + i / 16, .05 + .025 * i)
for i in range(6): add(music, tick(2300), 22 + i * .5, .4)
add(music, riser(2), 23, .5)
for t in (4, 8, 18, 25): add(music, boom(), t, .75)
# "in time!": the band stops, one ringing chord; then the sign-off
for n in (48, 60, 64, 67, 72, 76): x = saw(hz(n), T(1.05)); add(tonal, flt(x, 3800) * env(len(x), .003, .5), 25, .2, (n % 3 - 1) * .5)
add(music, boom(), 26, .6)
for i, t in enumerate((26, 26.5, 27, 27.5, 28)): K(t, .6); add(music, clap(), t, .3 if i % 2 else 0)
for i in range(16): add(tonal, flt(saw(hz([60, 64, 67, 72, 76, 72, 67, 64][i % 8] + 12), T(.24)), 2600) * env(int(.24 * SR), .003, .08), 26 + i / 8, .26, .5 if i % 2 else -.5)
for n in (36, 48, 55, 60, 64, 67, 72): x = saw(hz(n), T(2)); add(tonal, flt(x, 2300) * env(len(x), .005, .8) * np.clip((2 - T(2)) / .5, 0, 1), 28, .2, (n % 3 - 1) * .5)
add(music, boom(), 28, .5)
ir = R.standard_normal((int(1.1 * SR), 2)) * np.exp(-np.arange(int(1.1 * SR)) / SR * 5)[:, None]; ir /= np.sqrt((ir ** 2).sum(0))
tonal = tonal * duck[:, None]; tonal += .28 * np.stack([fftconvolve(tonal[:, c], ir[:, c])[:N] for c in (0, 1)], 1); music += tonal

# ---- effects, at the same moments as the picture
for t in (0, 1): add(fx, boom(), t, .5)
add(fx, whoosh(), .7, .5)
for i, t in enumerate((2, 2.5, 3, 3.25, 3.5, 3.62)): add(fx, bell(88 - (i % 2) * 4, .16), t, .3, (-.6, .6, -.7, .7, 0, .1)[i]); add(fx, bell(93 - (i % 2) * 4, .16), t + .07, .25, 0)
add(fx, whoosh(.5), 3.55, .9); add(fx, whoosh(.35, False), 4, .6); add(fx, whoosh(.35), 5.0, .5)
for a, b, n in ((5.45, 6.35, 15), (8.6, 9.75, 15), (15.05, 17.1, 26), (22.1, 22.5, 9)):
    for i in range(n): add(fx, click(), a + (b - a) * i / n + R.uniform(-.008, .008), .16 if a != 15.05 else .07, R.uniform(-.3, .3))
for t in (6.45, 11.88, 22.7): add(fx, click(), t, .6); add(fx, click(), t + .06, .35)
for i in range(4): add(fx, pop((69, 72, 76, 81)[i]), 6.5 + i * .25, .6, -.4 + i * .27)
for t in (8, 12, 14.3, 18): add(fx, whoosh(.4), t - .12, .7)
add(fx, pop(76), 10, .4); add(fx, bell(84, .4), 10.75, .4); add(fx, pop(64), 12.5, .8); add(fx, boom(), 12.5, .3); add(fx, pop(60), 13, .7); add(fx, pop(79), 14.5, .4)
for i in range(5): add(fx, bell((72, 76, 79, 84, 88)[i], .4), 15 + i * .5, .28, -.5 + i * .25)
add(fx, bell(74, .4), 17.25, .22)
for i in range(4): add(fx, whoosh(.24), 17.9 + i * .5, .6, (-1) ** i * .5)
for i in range(6): add(fx, whoosh(.14), 19.95 + i * .25, .45, (-1) ** i * .6); add(fx, pop(72 + i * 2), 20 + i * .25, .3)
add(fx, whoosh(.4), 21.35, .7); add(fx, pop(72), 22, .4); add(fx, whoosh(.5), 22.7, 1.)
for i, t in enumerate((23.5, 24, 24.5)): add(fx, pop((76, 79, 84)[i]), t, .5, (-.6, .6, 0)[i])
crowd = flt(R.standard_normal(int(2.6 * SR)), [700, 3800], 'band') * (R.random(int(2.6 * SR)) ** 6); t = T(2.6); crowd = crowd * np.minimum(t / .5, 1) * np.clip((2.6 - t) / 1.2, 0, 1); add(fx, crowd, 23.6, 1.5, -.2); add(fx, np.roll(crowd, 700), 23.6, 1.5, .2)
for i, n in enumerate((72, 76, 79, 84)): add(fx, bell(n, .7), 25.02 + i * .05, .35, -.4 + i * .27); add(fx, bell(n + 12, .5), 26.5 + i * .04, .16)
add(fx, whoosh(.35), 25.8, .6); add(fx, pop(72), 28, .5); add(fx, bell(84, .9), 28.02, .4)

# ---- voice: pauses tightened, sped up only as much as a line needs to fit its place
def load(f):
    return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
def tighten(x, keep=.13):
    w = SR // 100; e = np.array([np.sqrt((x[i:i + w] ** 2).mean()) for i in range(0, len(x) - w, w)]); on = e > .012; out, i = [], 0; segs = []
    while i < len(on):
        j = i
        while j < len(on) and on[j] == on[i]: j += 1
        segs.append((on[i], i, j)); i = j
    for n, (o, a, b) in enumerate(segs):
        c = x[a * w:b * w]
        if not o and (n == 0 or n == len(segs) - 1): c = c[:int(.03 * SR)] if n else c[-int(.02 * SR):]
        elif not o and len(c) > keep * SR: h = int(keep * SR / 2); c = np.concatenate([c[:h], c[-h:]])
        out.append(c)
    return np.concatenate(out)
def tempo(x, k):
    if k <= 1.005: return x
    return np.frombuffer(subprocess.run(['ffmpeg', '-loglevel', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', f'atempo={k:.4f}', '-f', 'f32le', '-'], input=x.astype(np.float32).tobytes(), capture_output=True, check=True).stdout, np.float32).astype(float)
for s in json.load(open(os.path.join(DIR, 'script.th.json'), encoding='utf-8'))['scenes']:
    x = load(os.path.join(OUT, 'audio', s['id'] + '.mp3')); bits = [(s['at'], x)]
    if 'cut' in s: k = int(s['cut'] * SR); bits = [(s['at'], x[:k]), (s['at2'], x[k:])]   # one line, two moments
    for at, y in bits:
        y = tighten(y); k = max(1.04, len(y) / SR / s['max']); y = tempo(y, k); y = flt(y, 90, 'high'); y /= np.sqrt((y[np.abs(y) > .02] ** 2).mean()) / .16
        print(f"{s['id']:8} {at:5.2f} -> {at + len(y) / SR:5.2f}  x{k:.2f}"); add(voice, np.tanh(y * 1.25) / 1.1, at, 1.)
e = np.abs(voice).max(1); w = int(.12 * SR); e = np.convolve(e > .03, np.ones(w) / w, 'same'); dip = 1 - .55 * np.clip(e * 1.6, 0, 1)
rms = lambda x: np.sqrt((x ** 2).mean()); music *= .15 / rms(music[8 * SR:14 * SR])
# how loud each part is: held back while the clock runs, open at the drops, back a little while the AI explains
ride = np.interp(np.arange(N) / SR, [0, 2, 3.9, 4, 7.9, 8, 13.9, 14.3, 17.5, 18, 22, 25, 26, 30], [.5, .6, .8, .7, .75, 1, 1, .62, .7, 1.1, 1, 1.1, .9, .85])[:, None]; music *= ride; fx *= np.sqrt(ride)
on = e > .5; print('voice over the rest: %.1f dB' % (20 * np.log10(rms(voice[on] * 1.15) / rms((music * dip[:, None] + fx * .3)[on]))))
mix = music * dip[:, None] + fx * .30 * (1 - .3 * np.clip(e, 0, 1))[:, None] + voice * 1.15
mix = np.tanh(mix * 1.05); fade = np.ones(N); k = int(.35 * SR); fade[-k:] = np.linspace(1, 0, k); mix *= fade[:, None]
wav = os.path.join(OUT, 'sound.wav'); p = subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'pcm_f32le', wav + '.tmp.wav'], input=mix.astype(np.float32).tobytes(), check=True)
# one fixed gain to -14 LUFS (what YouTube, Facebook and TikTok aim for), then a limiter, so the quiet parts stay quiet
m = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav + '.tmp.wav', '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr; lufs = float(m[m.rindex('I:') + 2:].split()[0])
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav + '.tmp.wav', '-af', f'volume={-14 - lufs}dB,alimiter=limit=0.84:level=0', '-ar', str(SR), wav], check=True); os.remove(wav + '.tmp.wav')
for src, name in (('motion.mp4', 'canvy-promo-30s.mp4'), ('motion-tall.mp4', 'canvy-promo-30s-9x16.mp4')):
    if not os.path.exists(os.path.join(OUT, src)): continue
    dest = os.path.join(OUT, name); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', os.path.join(OUT, src), '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-t', '30', '-movflags', '+faststart', dest], check=True); print(dest)
