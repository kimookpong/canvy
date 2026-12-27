"""Takes the drawings for the promo from Canvy itself, so the film shows what the editor really draws.
Run: python3 video/promo/extract.py          -> video/promo/out/art.json
     python3 video/promo/extract.py --tall   -> video/promo/out/art-tall.json (the flow runs downwards, for 9:16)"""
import json, os, sys, http.server, threading, functools
from playwright.sync_api import sync_playwright
DIR = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(DIR))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
TALL = '--tall' in sys.argv; NAME = 'art-tall.json' if TALL else 'art.json'
JS = r"""async(tall)=>{
  await document.fonts.ready; const out={};
  const grab=(name,list,look)=>{const p=n=>name+'_'+n;els=list;doc.elements=list;doc.style=look;const b=unionBox(list);
    out[name]={look,bg:S().bg,dot:S().dot,box:b,els:list.map(e=>{let svg=renderEl(e).replace(/id="([^"]+)"/g,(m,i)=>m.startsWith('data')?m:`id="${p(i)}"`).replace(/url\(#([^)]+)\)/g,(m,i)=>`url(#${p(i)})`);
      const q=bbox(e);return{id:e.id,type:e.type,label:e.label||'',x:q.x,y:q.y,w:q.w,h:q.h,start:e.start,end:e.end,svg}})}};
  openDoc(newDoc());if(tall)props.dir='TB';applyCommand('user:ลูกค้า -> สั่งซื้อ -> จ่ายเงิน -> จัดส่ง');
  const a=JSON.parse(JSON.stringify(els)),refs=a.map(e=>e.id),n=l=>a.findIndex(e=>e.label===l)+1,arr=a.findIndex(e=>e.type==='arrow'&&e.start===a[n('สั่งซื้อ')-1].id)+1;
  const r=editResult(`add new1: decision: มีของ?\ninsert new1 on ${arr}\nadd new2: note: แจ้งลูกค้า\nconnect new1 -> new2: ไม่มี`,refs,'k');
  out.edit={bad:r.bad};const b=JSON.parse(JSON.stringify(r.els));
  // the "no" branch reads better right under the question
  const q=b.find(e=>e.label==='มีของ?'),w=b.find(e=>e.label==='แจ้งลูกค้า');w.x=q.x+q.w/2-w.w/2;w.y=q.y+q.h+95;
  // for 9:16: one straight column with shorter gaps, so the labels stay readable on a phone; the "no" branch goes to the side
  if(tall){for(const l of[a,b]){let y=0;for(const k of['ลูกค้า','สั่งซื้อ','มีของ?','จ่ายเงิน','จัดส่ง']){const e=l.find(e=>e.label===k);if(!e)continue;const h=bbox(e).h;e.x=-e.w/2;e.y=y;y+=h+(e.type==='person'?56:50)}}w.x=q.x+q.w+80;w.y=q.y+q.h/2-w.h/2;props.dir='LR'}
  const looks=Object.keys(STYLES);out.looks=looks;grab('a',a,'pencil');for(const l of looks)grab('b_'+l,JSON.parse(JSON.stringify(b)),l);
  let i=0;out.types=[];for(const[k,c]of Object.entries(DIAGRAM_SAMPLES)){openDoc(newDoc());doc.style='pencil';if(applyCommand(c)){grab('t'+i,els,'pencil');out.types.push([k,'t'+i]);i++}}
  return out}"""
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1600, 'height': 900}); pg.goto(f'http://127.0.0.1:{srv.server_port}/app/?lang=th'); pg.wait_for_function("typeof doc!=='undefined'&&doc&&STORE.ok"); pg.wait_for_timeout(1500)
    art = pg.evaluate(JS, TALL); b.close()
json.dump(art, open(os.path.join(DIR, 'out', NAME), 'w', encoding='utf-8'), ensure_ascii=False)
print(art['looks'], [t[0] for t in art['types']], art['a']['box'], art['b_pencil']['box'], art['edit']); print([(e['label'], round(e['x']), round(e['y']), round(e['w']), round(e['h'])) for e in art['b_pencil']['els'] if e['type'] != 'arrow'])
print(art['a']['els'][1]['svg'][:900]); print([e for e in art['a']['els'] if e['type']=='arrow'][0]['svg'][:700])
