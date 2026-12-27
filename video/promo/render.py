"""Renders the promo (index.html) into video/promo/out/motion.mp4, several parts at a time.
Run: python3 video/promo/render.py [--tall] [--fps 60]   (--tall: 1080x1920 for TikTok and Reels -> out/motion-tall.mp4)
     python3 video/promo/render.py [--tall] --stills 1,2.5,8  -> out/stills.png (a contact sheet)"""
import json, os, sys, subprocess
from concurrent.futures import ProcessPoolExecutor
from playwright.sync_api import sync_playwright
DIR = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(DIR, 'out'); LEN = 30
arg = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
TALL = '--tall' in sys.argv; W, H = (1080, 1920) if TALL else (1920, 1080); X = '-tall' if TALL else ''
def page(p):
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': W, 'height': H}); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script(f'window.CAPTURE=true;window.TALL={str(TALL).lower()};window.ART=' + open(os.path.join(OUT, f'art{X}.json'), encoding='utf-8').read())
    pg.goto('file://' + os.path.join(DIR, 'index.html')); pg.wait_for_load_state('networkidle')
    if errs: raise SystemExit(errs)
    pg.evaluate("async()=>{for(const w of [400,500,600,700,800])await document.fonts.load(w+' 40px \"Playpen Sans Thai\"','กขABC012');await document.fonts.ready;for(let t=0;t<30;t+=.5)render(t)}"); pg.wait_for_timeout(300)
    return b, pg
def part(a):
    i, f0, f1, fps = a; dest = os.path.join(OUT, f'part{X}{i}.mp4')
    ff = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', str(fps), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-threads', '2', dest], stdin=subprocess.PIPE)
    with sync_playwright() as p:
        b, pg = page(p)
        for n in range(f0, f1): pg.evaluate(f'render({n / fps})'); ff.stdin.write(pg.screenshot(type='jpeg', quality=95))
        b.close()
    ff.stdin.close(); ff.wait(); return dest
if __name__ == '__main__':
    if '--stills' in sys.argv:
        ts = [float(x) for x in arg('--stills').split(',')]; d = os.path.join(OUT, 'stills'); os.makedirs(d, exist_ok=True); [os.remove(os.path.join(d, x)) for x in os.listdir(d)]
        with sync_playwright() as p:
            b, pg = page(p)
            for i, t in enumerate(ts): pg.evaluate(f'render({t})'); pg.screenshot(path=os.path.join(d, f'{i:02d}.png'))
            b.close()
        cols = int(arg('--cols', 4)); subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', os.path.join(d, '%02d.png'), '-vf', f'scale={1920 // cols}:-1,tile={cols}x{-(-len(ts) // cols)}:padding=6', '-frames:v', '1', os.path.join(OUT, 'stills.png')], check=True); sys.exit()
    fps = int(arg('--fps', 60)); N = LEN * fps; J = 6
    with ProcessPoolExecutor(J) as ex: parts = list(ex.map(part, [(i, N * i // J, N * (i + 1) // J, fps) for i in range(J)]))
    lst = os.path.join(OUT, f'parts{X}.txt'); open(lst, 'w').write(''.join(f"file '{x}'\n" for x in parts))
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', os.path.join(OUT, f'motion{X}.mp4')], check=True); [os.remove(x) for x in parts + [lst]]
    print(os.path.join(OUT, f'motion{X}.mp4'), N, 'frames')
