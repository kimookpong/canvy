"""Renders the motion-graphic intro (video/motion/index.html) frame by frame into video/out/motion.mp4 (no sound).
Run:  python3 video/render.py [--fps 30] [--from 0 --to 12] [--no-captions]
Scene lengths follow the voice-over (video/out/durations.json from tts.mjs); without it they are estimated from the text.
Then: node video/build.mjs  (adds the voice and writes the final video and subtitles)."""
import json, os, re, sys, subprocess, html
from playwright.sync_api import sync_playwright

DIR = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(DIR); OUT = os.path.join(DIR, 'out')
SCRIPT = json.load(open(os.path.join(DIR, 'script.th.json'), encoding='utf-8'))
arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
FPS = int(arg('--fps', 30)); T0 = float(arg('--from', 0)); T1 = arg('--to'); LEAD = 0.3
dur_file = os.path.join(OUT, 'durations.json'); DUR = json.load(open(dur_file)) if os.path.exists(dur_file) else {}

def timeline():
    sc = []
    for s in SCRIPT['scenes']:
        voice = DUR.get(s['id']) or len(s['say']) / 12.5  # calm Thai pace when there is no audio yet
        sc.append({'id': s['id'], 'len': round(LEAD + voice + SCRIPT.get('gap', 0.6), 3), 'sub': s['sub']})
    return {'lead': LEAD, 'scenes': sc}

def type_cards():
    """The ten diagram thumbnails from the landing page, with their Thai names."""
    page = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    th = json.JSONDecoder().raw_decode(page, page.index('var TH=') + 7)[0]
    out = []
    for m in re.finditer(r'<article class="tcard[^"]*"><div class="tv dots">(<svg.*?</svg>)</div><div class="tt"><h3>(.*?)</h3>.*?<code>(.*?)</code>', page, re.S):
        en = html.unescape(m.group(2)); out.append({'svg': m.group(1), 'th': th.get(en, en), 'code': html.unescape(m.group(3))})
    return out

def main():
    os.makedirs(OUT, exist_ok=True)
    tl = timeline(); json.dump(tl, open(os.path.join(OUT, 'timeline.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    total = sum(s['len'] for s in tl['scenes']); end = min(total, float(T1)) if T1 else total
    n = int(round((end - T0) * FPS)); dest = os.path.join(OUT, 'motion.mp4')
    ff = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-',
                           '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dest], stdin=subprocess.PIPE)
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1920, 'height': 1080})
        init = f"window.CAPTURE=true;window.TIMELINE={json.dumps(tl, ensure_ascii=False)};window.TYPE_CARDS={json.dumps(type_cards(), ensure_ascii=False)};window.CAPTIONS={'false' if '--no-captions' in sys.argv else 'true'};"
        pg.add_init_script(init)
        pg.goto('file://' + os.path.join(DIR, 'motion', 'index.html')); pg.wait_for_load_state('networkidle'); pg.evaluate("document.fonts.ready")
        pg.evaluate("document.querySelectorAll('.scene').forEach(s=>s.style.display='')"); pg.wait_for_timeout(300)  # let every font face load
        for i in range(n):
            pg.evaluate(f"render({T0 + i / FPS})")
            ff.stdin.write(pg.screenshot(type='jpeg', quality=94))
            if i % (FPS * 5) == 0: print(f'  {T0 + i / FPS:5.1f} / {end:.1f} s', flush=True)
        b.close()
    ff.stdin.close(); ff.wait()
    print(f'{dest}  {end - T0:.1f} s, {n} frames')

if __name__ == '__main__': main()
