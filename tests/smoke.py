"""Canvy smoke tests. Run:  pip install playwright && playwright install chromium && python tests/smoke.py
Serves the repo on a local port and drives the editor in headless Chromium."""
import http.server, threading, functools, sys, os, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_port}'
failures = []

def check(name, cond):
    print(('ok   ' if cond else 'FAIL ') + name)
    if not cond: failures.append(name)

with sync_playwright() as p:
    exe = os.environ.get('CHROME_PATH')
    b = p.chromium.launch(**({'executable_path': exe} if exe else {}))
    ctx = b.new_context(viewport={'width': 1280, 'height': 800})
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(BASE + '/app/'); pg.wait_for_function("typeof doc !== 'undefined' && doc && STORE.ok")

    pg.evaluate("applyCommand('user:Customer -> Web app -(HTTPS)-> API -> db:Orders, API -> queue:Jobs')")
    check('typed diagram creates shapes and arrows', pg.evaluate("els.filter(e=>e.type==='arrow').length") == 4)
    check('arrow label parsed', pg.evaluate("els.some(e=>e.type==='arrow'&&e.label==='HTTPS')"))

    pg.keyboard.press('Escape'); pg.keyboard.press('r')
    pg.mouse.move(200, 650); pg.mouse.down(); pg.mouse.move(320, 720, steps=4); pg.mouse.up()
    check('draw a rectangle', pg.evaluate("els.at(-1).type") == 'rect')
    pg.keyboard.press('Enter'); pg.keyboard.type('Hello ไทย'); pg.keyboard.press('Enter')
    check('edit a label in Thai', pg.evaluate("els.at(-1).label") == 'Hello ไทย')

    n = pg.evaluate("els.length"); pg.keyboard.press('Control+z')
    check('undo', pg.evaluate("els.at(-1).label") != 'Hello ไทย' or pg.evaluate("els.length") < n)
    pg.keyboard.press('Control+Shift+z')

    pg.wait_for_timeout(500); pg.reload(); pg.wait_for_function("typeof doc !== 'undefined' && doc && els.length > 0")
    check('diagram survives a reload (IndexedDB)', pg.evaluate("els.length") >= n - 1)
    check('data lives in IndexedDB', pg.evaluate("STORE.ok") is True)

    code = pg.evaluate("packDoc()")
    pg.evaluate("openDoc(newDoc('Other'))")
    pg.evaluate(f"location.hash='#d={code}'"); pg.wait_for_timeout(600)
    check('share link opens in an open tab', pg.evaluate("els.length") >= 5)

    pg.evaluate("view.x=-20000;renderView()")  # empty canvas under the cursor
    pg.mouse.click(700, 400, button='right'); pg.wait_for_timeout(100)
    check('right-click opens the quick menu', pg.evaluate("document.querySelector('#dialMenu').classList.contains('show')"))
    pg.keyboard.press('Escape')

    pg.evaluate("setLang('th')")
    check('Thai interface', pg.inner_text('#btnShare').strip() == 'แชร์')
    pg.evaluate("setLang('en')")

    check('Mermaid round trip', 'flowchart' in pg.evaluate("toMermaid()"))
    # ---- phase 2 ----
    pg.evaluate("openDoc(newDoc('Phase 2'));view={x:640,y:400,z:1};render()")
    pg.evaluate("applyCommand('Alpha -> Beta')"); pg.keyboard.press('Escape')
    a = pg.evaluate("(()=>{const e=els.find(x=>x.label==='Alpha');return [e.x,e.y,e.w,e.h]})()")
    b0 = pg.evaluate("(()=>{const e=els.find(x=>x.label==='Beta');return [e.x,e.y,e.w,e.h]})()")
    # drag Beta so its top is 4px off Alpha's top: it should snap level
    sx = lambda wx: wx*1+640; sy = lambda wy: wy*1+400
    cx, cy = sx(b0[0]+b0[2]/2), sy(b0[1]+b0[3]/2)
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx+30, cy+60, steps=4); pg.mouse.move(cx+30, cy+(a[1]-b0[1])+4, steps=3)
    check('smart guide shows while dragging', pg.evaluate("guides.length") > 0)
    pg.mouse.up()
    check('snaps level with a neighbour', abs(pg.evaluate("els.find(x=>x.label==='Beta').y") - a[1]) < 0.5)

    pg.evaluate("sel=new Set(els.filter(e=>e.type!=='arrow').map(e=>e.id));groupSel()")
    scr = lambda lab: pg.evaluate("(l=>{const e=els.find(x=>x.label===l);return [(e.x+e.w/2)*view.z+view.x,(e.y+e.h/2)*view.z+view.y]})", lab)
    pg.evaluate("sel.clear();render()")
    pg.mouse.click(*scr('Alpha'))
    check('clicking one grouped shape selects the group', pg.evaluate("sel.size") >= 2)
    pg.evaluate("lockSel()"); pg.wait_for_timeout(450)  # not a double-click
    pg.mouse.click(*scr('Alpha'))
    check('locked shapes ignore clicks', pg.evaluate("sel.size") == 0)
    pg.evaluate("sel=new Set(els.filter(e=>e.locked).map(e=>e.id));lockSel();sel.clear();render()")

    pg.evaluate("applyCommand('Ein Satz der viel zu lang ist um in eine einzige Zeile zu passen und umbrechen muss')")
    check('long labels wrap instead of growing forever', pg.evaluate("(()=>{const e=els.at(-1);return e.w<=330&&shownLabel(e).includes('\\n')})()"))
    pg.evaluate("applyCommand('ระบบจัดการคำสั่งซื้อและการชำระเงินสำหรับร้านค้าออนไลน์ขนาดใหญ่มาก')")
    check('Thai labels wrap on word boundaries', pg.evaluate("(()=>{const e=els.at(-1);const t=shownLabel(e);return t.includes('\\n')&&t.replace(/\\n/g,'')===e.label})()"))

    pg.evaluate("sel.clear();render()")
    pg.evaluate("view={x:640,y:400,z:1};renderView()")
    al = pg.evaluate("(()=>{const e=els.find(x=>x.label==='Alpha');return [(e.x+e.w)*view.z+view.x,(e.y+e.h/2)*view.z+view.y]})()")
    pg.mouse.move(al[0]-10, al[1]); pg.wait_for_timeout(50)
    pg.mouse.move(al[0]+20, al[1]); pg.mouse.down(); pg.mouse.up(); pg.wait_for_timeout(100)
    pg.keyboard.press('Escape')
    check('quick-connect + adds a connected shape', pg.evaluate("els.filter(e=>e.type==='arrow'&&e.start===els.find(x=>x.label==='Alpha').id).length") >= 2)

    pg.evaluate("""(async()=>{const c=document.createElement('canvas');c.width=40;c.height=30;const g=c.getContext('2d');g.fillStyle='#d95b35';g.fillRect(0,0,40,30);
      const b=await new Promise(r=>c.toBlob(r,'image/png'));await addImage(new File([b],'x.png',{type:'image/png'}))})()""")
    pg.wait_for_timeout(300)
    check('images can be added', pg.evaluate("els.some(e=>e.type==='image'&&e.src.startsWith('data:image/'))"))
    check('links leave images out', 'image' not in pg.evaluate("packDoc().then(c=>unpack(c)).then(d=>d.e.map(e=>e.type).join())"))

    # ---- rotation, bends, cards, tables ----
    pg.evaluate("openDoc(newDoc('Rest of phase 2'));view={x:640,y:400,z:1};render()")
    pg.evaluate("applyCommand('One -> Two')"); pg.keyboard.press('Escape')
    one = lambda: pg.evaluate("(()=>{const e=els.find(x=>x.label==='One');return {x:e.x,y:e.y,w:e.w,h:e.h,rot:e.rot||0}})()")
    o = one(); pg.evaluate("sel=new Set([els.find(x=>x.label==='One').id]);render()")
    hx, hy = pg.evaluate("(()=>{const e=els.find(x=>x.label==='One');const h=rotHandle(e);return [h[0]*view.z+view.x,h[1]*view.z+view.y]})()")
    cx, cy = pg.evaluate("(()=>{const e=els.find(x=>x.label==='One');return [(e.x+e.w/2)*view.z+view.x,(e.y+e.h/2)*view.z+view.y]})()")
    pg.mouse.move(hx, hy); pg.mouse.down(); pg.mouse.move(cx+120, cy, steps=5); pg.mouse.up()
    check('rotate with the handle (snaps to 90°)', one()['rot'] == 90)
    check('rotated shape still hit-tests', pg.evaluate(f"hitTest(toWorld({cx},{cy}+{o['w']}/2-6))?.label") == 'One')
    pg.evaluate("sel=new Set([els.find(e=>e.type==='arrow').id]);render()")
    mx, my = pg.evaluate("(()=>{const g=arrowGeom(els.find(e=>e.type==='arrow'));return [g.mid[0]*view.z+view.x,g.mid[1]*view.z+view.y]})()")
    pg.mouse.move(mx, my); pg.mouse.down(); pg.mouse.move(mx, my-80, steps=5); pg.mouse.up()
    check('drag the arrow midpoint to bend it', pg.evaluate("arrowGeom(els.find(e=>e.type==='arrow')).kind") == 'curve')
    pg.evaluate("applyCommand('| Task | Owner | Status |')")
    check('typed table', pg.evaluate("els.at(-1).type==='table'&&els.at(-1).rows.length===2&&els.at(-1).rows[0][2]==='Status'"))
    t = pg.evaluate("(()=>{const e=els.at(-1);const r=cellRect(e,{r:1,c:0});return [(r.x+10)*view.z+view.x,(r.y+r.h/2)*view.z+view.y]})()")
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400); pg.mouse.dblclick(*t); pg.keyboard.type('Write docs'); pg.keyboard.press('Tab'); pg.keyboard.type('มานี'); pg.keyboard.press('Enter')
    check('edit table cells with Tab', pg.evaluate("JSON.stringify(els.at(-1).rows[1].slice(0,2))") == '["Write docs","มานี"]')
    pg.evaluate("sel=new Set([els.at(-1).id]);tableEdit('+row')")
    check('add a table row', pg.evaluate("els.at(-1).rows.length") == 3)
    pg.evaluate("applyCommand('card:Launch plan')")
    check('card shape', pg.evaluate("els.some(e=>e.type==='card'&&e.label==='Launch plan')"))
    # ---- speed: 500 elements must re-render well inside one 60 fps frame ----
    ms = pg.evaluate("""()=>{openDoc(newDoc('perf'));const L=[];for(let i=0;i<300;i++)L.push(makeShape(['rect','ellipse','diamond','cylinder','card'][i%5],(i%25)*170,Math.floor(i/25)*130,120,64,{label:'Node '+i}));
      for(let i=1;i<=200;i++)L.push(makeArrow(center(L[i-1]),center(L[i]),{start:L[i-1].id,end:L[i].id}));els=L;render();
      const t=[];for(let i=0;i<9;i++){L[i].x+=5;const a=performance.now();render();document.body.offsetHeight;t.push(performance.now()-a)}t.sort((a,b)=>a-b);return t[4]}""")
    check(f'500 elements: re-render after a move is fast ({ms:.1f} ms)', ms < 16)
    # ---- phase 3 ----
    pg.evaluate("openDoc(newDoc('Phase 3'));view={x:640,y:400,z:1};render()")
    pg.evaluate("runTemplate(TEMPLATES.find(t=>t.name==='วิเคราะห์ SWOT'))")
    check('SWOT template builds a frame and four cards', pg.evaluate("els.filter(e=>e.type==='card').length===4&&els.some(e=>e.type==='frame')"))
    pg.evaluate("runTemplate(TEMPLATES.find(t=>t.name==='ผังองค์กร'))")
    check('Thai org chart template', pg.evaluate("els.some(e=>e.label==='ผู้บริหาร')"))
    pdf = pg.evaluate("(async()=>{const b=await boxImage(frames()[0]?rectOf(frames()[0]):unionBox(els));const bytes=pdfBytes([b,b]);return [bytes.length,new TextDecoder('latin1').decode(bytes.slice(0,8)),new TextDecoder('latin1').decode(bytes.slice(-6))]})()")
    check('PDF bytes look right', pdf[0] > 5000 and pdf[1].startswith('%PDF-1.4') and 'EOF' in pdf[2])
    m = pg.evaluate("QR.encode('https://kimookpong.github.io/canvy/').length")
    check('QR code matrix', m == 29)
    ex = {"type":"excalidraw","elements":[{"id":"a","type":"rectangle","x":0,"y":0,"width":120,"height":60,"strokeColor":"#1e1e1e","backgroundColor":"#a5d8ff"},
          {"id":"t","type":"text","x":10,"y":10,"width":50,"height":20,"text":"Hello","containerId":"a"},
          {"id":"b","type":"ellipse","x":300,"y":0,"width":120,"height":60,"strokeColor":"#1e1e1e","backgroundColor":"transparent"},
          {"id":"r","type":"arrow","x":120,"y":30,"width":180,"height":0,"points":[[0,0],[180,0]],"startBinding":{"elementId":"a"},"endBinding":{"elementId":"b"},"endArrowhead":"arrow","strokeColor":"#1e1e1e"}]}
    conv = pg.evaluate("d=>{const o=excalidrawToCanvy(d);const r=o.find(e=>e.type==='rect'),a=o.find(e=>e.type==='arrow');return [r.label,r.fill,!!a.start&&!!a.end,a.ends]}", ex)
    check('Excalidraw import converts shapes, labels and bound arrows', conv == ['Hello','blue',True,'end'])
    pg.keyboard.press('Control+k'); pg.wait_for_timeout(100); pg.keyboard.type('present')
    check('command palette finds actions', 'Present' in pg.inner_text('#palList') or 'นำเสนอ' in pg.inner_text('#palList'))
    pg.keyboard.press('Escape')
    code = pg.evaluate("packDoc()")
    vp = ctx.new_page(); vp.on('pageerror', lambda e: errors.append('view: '+str(e)))
    vp.goto(BASE + '/app/?view=1#d=' + code); vp.wait_for_function("typeof doc!=='undefined'&&doc&&els.length>0")
    n_before = vp.evaluate("indexList().length")
    check('view-only link opens read-only', vp.evaluate("READONLY&&document.body.classList.contains('readonly')"))
    vp.mouse.move(600,400); vp.mouse.down(); vp.mouse.move(700,450,steps=3); vp.mouse.up()
    check('view-only link does not save a copy', vp.evaluate("indexList().length") == n_before and not vp.evaluate("indexList().some(d=>d.id===doc.id)"))
    vp.close()
    # ---- photo to diagram (shape/arrow detection; the OCR model itself is not downloaded in tests) ----
    PHOTO_JS = r'''
(light)=>{
 const c=document.createElement('canvas');c.width=1200;c.height=700;const g=c.getContext('2d');
 g.fillStyle='#fff';g.fillRect(0,0,1200,700);
 const lines=[];const F='28px sans-serif';g.font=F;g.textBaseline='middle';
 const label=(t,cx,cy)=>{g.fillStyle='#222';g.textAlign='center';g.fillText(t,cx,cy);const m=g.measureText(t);lines.push({text:t,x:cx-m.width/2-6,y:cy-20,w:m.width+12,h:40})};
 const arrow=(x1,y1,x2,y2)=>{g.strokeStyle='#333';g.lineWidth=3;g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.stroke();const a=Math.atan2(y2-y1,x2-x1);g.fillStyle='#333';g.beginPath();g.moveTo(x2,y2);g.lineTo(x2-18*Math.cos(a-.4),y2-18*Math.sin(a-.4));g.lineTo(x2-18*Math.cos(a+.4),y2-18*Math.sin(a+.4));g.fill()};
 g.lineWidth=3;g.strokeStyle='#222';
 g.fillStyle='#cfe3ff';g.fillRect(60,100,220,90);g.strokeRect(60,100,220,90);label('Start here',170,145);
 g.beginPath();g.moveTo(520,60);g.lineTo(660,145);g.lineTo(520,230);g.lineTo(380,145);g.closePath();g.fillStyle='#fff3c4';g.fill();g.stroke();label('Approve?',520,145);
 g.beginPath();g.ellipse(960,145,140,60,0,0,7);g.fillStyle='#fff';g.fill();g.stroke();label('Send to finance',960,145);
 g.strokeRect(410,420,220,90);label('Fix the form',520,465);label('Line two',520,495);
 arrow(282,145,375,145);
 arrow(662,145,817,145); label('yes',740,115);
 arrow(520,233,520,415);label('no',560,320);
 // a stray note with no border
 label('Note: printed text only',220,600);
 if(light){ // uneven light + noise like a phone photo
   const gr=g.createLinearGradient(0,0,1200,700);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(40,30,0,.35)');g.fillStyle=gr;g.fillRect(0,0,1200,700);
   const d=g.getImageData(0,0,1200,700);for(let i=0;i<d.data.length;i+=4){const n=(Math.random()-.5)*30;d.data[i]+=n;d.data[i+1]+=n;d.data[i+2]+=n}g.putImageData(d,0,0);
 }
 const r=analyzePhoto(c,lines);
 return {nodes:r.allNodes.map(n=>[n.text,n.kind,n.fill||'',!!n.isLabel]),edges:r.edges.map(e=>[r.allNodes[e.from].text,r.allNodes[e.to].text,e.label,e.sure])};
}'''
    for light in (False, True):
        r = pg.evaluate(PHOTO_JS, light)
        kinds = {n[0]: n[1] for n in r['nodes'] if not n[3]}
        check('photo: shapes found' + (' (uneven light)' if light else ''), kinds.get('Start here')=='rect' and kinds.get('Approve?')=='diamond' and kinds.get('Send to finance')=='ellipse' and kinds.get('Fix the form\nLine two')=='rect')
        check('photo: arrows, labels and directions' + (' (uneven light)' if light else ''), sorted(map(tuple, r['edges'])) == sorted([('Start here','Approve?','',True),('Approve?','Send to finance','yes',True),('Approve?','Fix the form\nLine two','no',True)]))
    # ---- the handwritten example photo (text boxes as the real reader returned them) ----
    LINES=[["Lanp des' werk",100,108,485,126,.83],["No",516,451,73,73,1],["Lawp",232,462,143,81,.84],["Nes",302,762,105,95,.83],["B๙b",241,960,128,87,.91],["buwred ou?",167,1034,285,91,.81],["Ne",321,1260,87,88,.96]]
    WEAK=[["",609,490,319,150,.46],["",168,520,303,137,.43],["Yes",501,961,90,82,.65],["",625,984,318,148,.48],["Repaic lanp",124,1394,347,130,.79]]
    r = pg.evaluate("""async([L,W])=>{const img=await createImageBitmap(await (await fetch('samples/flowchart-photo.jpg')).blob());
      const lines=L.map(([text,x,y,w,h,conf])=>({text,x,y,w,h,conf}));lines.weak=W.map(([text,x,y,w,h,conf])=>({text,x,y,w,h,conf,weak:true}));
      const r=analyzePhoto(img,lines);return {kinds:r.nodes.map(n=>n.kind).sort().join(','),edges:r.edges.map(e=>e.from+'>'+e.to+':'+e.label)}}""",[LINES,WEAK])
    check('example photo: 4 boxes and 2 diamonds on lined paper', r['kinds']=='diamond,diamond,rect,rect,rect,rect')
    check('example photo: 5 arrows, all with their Yes/No labels but the first', len(r['edges'])==5 and sum(1 for e in r['edges'] if e.split(':')[1])==4)
    # ---- tilted photos are straightened before reading ----
    errs = pg.evaluate("""async()=>{const src=await createImageBitmap(await (await fetch('samples/flowchart-photo.jpg')).blob());const out=[];
      for(const deg of[-4,2,5]){const W=src.width+80,H=src.height+80,c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');
        g.fillStyle='#f4f1ea';g.fillRect(0,0,W,H);g.translate(W/2,H/2);g.rotate(deg*Math.PI/180);g.drawImage(src,-src.width/2,-src.height/2);out.push(Math.abs(estimateSkew(c)-deg))}return out}""")
    check('photo tilt is measured within 0.6 degrees', max(errs) <= 0.6)
    # ---- layout never stacks boxes on each other (loop + skipping arrows) ----
    ov = pg.evaluate(r"""()=>{openDoc(newDoc('ov'));applyCommand('user:ผู้ใช้ -> Hey Hub -> PetScene\nHey Hub -> เพลง\nเพลง -> heynp -> io:Now Playing\nHey Hub -> AIUsageService\nAIUsageService -> cloud:API\nAIUsageService -(80/95%)-> PetScene\nHey Hub -> UpdateService\nUpdateService -> cloud:GitHub Releases\nUpdateService -(ใหม่)-> Hey Hub');
      const S=els.filter(e=>SHAPES.has(e.type));let n=0;for(let i=0;i<S.length;i++)for(let j=i+1;j<S.length;j++){const a=S[i],b=S[j];if(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h)n++}return n}""")
    check('typed diagrams never stack boxes on each other', ov == 0)
    # ---- command links (#c=) ----
    cp = ctx.new_page(); cp.goto(BASE + '/app/#c=' + 'start:%E0%B8%A2%E0%B8%B7%E0%B9%88%E0%B8%99 -> {OK%3F}%0A{OK%3F} -(yes)-> end:Done&title=Link%20test&dir=TB&style=ink'); cp.wait_for_timeout(700)
    r = cp.evaluate("({n:doc.name,s:doc.style,k:els.filter(e=>SHAPES.has(e.type)).map(e=>e.type).join(),a:els.filter(e=>e.type==='arrow').map(a=>a.label||'').join(),h:location.hash})")
    check('command link builds a diagram', r['n']=='Link test' and r['s']=='ink' and r['k']=='pill,diamond,pill' and r['a']==',yes' and r['h']=='')
    cp.close()
    pg.evaluate("view={x:-3000,y:-3000,z:1};renderView()")
    check('minimap shows when the diagram is off screen', pg.evaluate("getComputedStyle(document.querySelector('#minimap')).display") == 'block')

    # ---- more diagram types (app/diagrams.js) ----
    kinds = pg.evaluate("""(()=>{const out={};for(const[n,src]of Object.entries(DIAGRAM_SAMPLES)){openDoc(newDoc(n));applyCommand(src);out[n]=[...new Set(els.map(e=>e.type))].sort().join()}return out})()""")
    check('sequence diagram: people, boxes, messages and an alt frame', all(t in kinds['Sequence'] for t in ('person','rect','arrow','frame')))
    check('state diagram: start and end pills', pg.evaluate("openDoc(newDoc('s'));applyCommand(DIAGRAM_SAMPLES['State diagram']);els.filter(e=>e.type==='pill').map(e=>e.label).sort().join()") == 'End,Start')
    check('state diagram: loops back without breaking the top-down order', pg.evaluate("(()=>{const y=l=>els.find(e=>e.label===l).y;return y('Start')<y('Draft')&&y('Draft')<y('Review')&&y('Review')<y('Approved')})()"))
    check('mind map: centre plus branches', pg.evaluate("openDoc(newDoc('m'));applyCommand(DIAGRAM_SAMPLES['Mind map']);els.filter(e=>e.type==='arrow').length===els.filter(e=>e.type!=='arrow').length-1&&els.some(e=>e.type==='ellipse'&&e.label==='Canvy')"))
    check('ER diagram: tables joined with crow\'s feet', kinds['ER diagram'] == 'arrow,table' and pg.evaluate("openDoc(newDoc('e'));applyCommand(DIAGRAM_SAMPLES['ER diagram']);els.some(e=>e.ends==='crow')&&els.find(e=>e.type==='table'&&e.rows[0][0]==='CUSTOMER').rows.length===4"))
    check('class diagram: cards and inheritance triangles', pg.evaluate("openDoc(newDoc('c'));applyCommand(DIAGRAM_SAMPLES['Class diagram']);els.filter(e=>e.ends==='tri').length===2&&els.find(e=>e.label.startsWith('Animal')).type==='card'"))
    check('class diagram: parent sits above children', pg.evaluate("els.find(e=>e.label.startsWith('Animal')).y<els.find(e=>e.label.startsWith('Duck')).y"))
    check('timeline, gantt, kanban, quadrant build', kinds['Timeline'].count('pill') and 'rect' in kinds['Gantt chart'] and 'diamond' in kinds['Gantt chart'] and kinds['Kanban board'] == 'frame,sticky' and 'ellipse' in kinds['Quadrant chart'])
    check('gantt: "after" starts when the other task ends', pg.evaluate("openDoc(newDoc('g'));applyCommand('gantt\\n  A :a1, 2026-01-01, 10d\\n  B :after a1, 5d');(()=>{const r=els.filter(e=>e.type==='rect');return Math.abs(r[1].x-(r[0].x+r[0].w))<1})()"))
    pg.evaluate("location.hash='#c='+encodeURIComponent('sequenceDiagram\\n  actor U\\n  U->>API: hi\\n  API-->>U: ok')+'&title=Seq'"); pg.wait_for_timeout(600)
    check('command link builds a sequence diagram', pg.evaluate("doc.name.startsWith('Seq')&&els.some(e=>e.type==='person')&&els.filter(e=>e.type==='arrow'&&e.label).length===2"))
    check('new types show in Templates', pg.evaluate("TEMPLATES.some(t=>t.name==='Mind map')&&TEMPLATES.some(t=>t.name==='Gantt chart')"))
    check('UML arrow ends draw', all(pg.evaluate(f"(()=>{{openDoc(newDoc('x'));applyCommand('A -> B');const a=els.find(e=>e.type==='arrow');a.ends='{k}';return renderArrow(a).includes('Z\"')}})()") for k in ('tri','dia','odia')))
    # ---- arrows and the name under a person or icon ----
    pg.evaluate("""()=>{window.nameCase=(type,dx,dy,opt={})=>{openDoc(newDoc('Name'));const base={fill:'none',stroke:'ink',sw:2,fs:'m',seed:1};
      setEls([{...base,id:'p',type,icon:'server',x:0,y:0,w:60,h:98,label:opt.label??'ลูกค้าประจำ'},{...base,id:'b',type:'rect',x:dx-30,y:dy,w:120,h:64,label:'B'},
        {...base,id:'a',type:'arrow',points:[[0,0],[1,1]],start:opt.into?'b':'p',end:opt.into?'p':'b',label:'',ends:'end',...(opt.arrow||{})}]);
      const p=byId('p'),b=byId('b'),g=arrowGeom(byId('a')),m=measure(p.label||'',FS.m),L=30-m.w/2,R=30+m.w/2,T=p.y+p.h+6,B=T+m.h;let cross=false;
      for(let i=1;i<g.poly.length;i++)for(let k=0;k<=100;k++){const x=g.poly[i-1][0]+(g.poly[i][0]-g.poly[i-1][0])*k/100,y=g.poly[i-1][1]+(g.poly[i][1]-g.poly[i-1][1])*k/100;if(p.label&&x>L&&x<R&&y>T&&y<B)cross=true}
      return{cross,down:g.p2[1]>g.p1[1],p1:g.p1,p2:g.p2,bottom:B}}}""")
    for kind in ('person', 'icon'):
        check(f'arrow down from the {kind} starts below its name', pg.evaluate("k=>{const r=nameCase(k,0,260);return !r.cross&&r.p1[1]>=r.bottom&&r.down}", kind))
    check('arrow up into a person stops below the name', pg.evaluate("(()=>{const r=nameCase('person',0,260,{into:true});return !r.cross&&r.p2[1]>=r.bottom&&!r.down})()"))
    check('slanted arrows go round the name too', pg.evaluate("[-320,-200,-120,-60,60,120,200,320].every(dx=>!nameCase('person',dx,260).cross)"))
    check('elbow and bent arrows clear the name', pg.evaluate("!nameCase('person',160,260,{arrow:{route:'elbow'}}).cross&&!nameCase('person',0,300,{arrow:{bend:[60,210]}}).cross"))
    check('sideways and upward arrows still meet the figure itself', pg.evaluate("(()=>{const s=nameCase('person',300,17),u=nameCase('person',0,-200);return Math.abs(s.p1[0]-67)<1&&Math.abs(u.p1[1]+7)<1})()"))
    check('a person without a name keeps the arrow at the feet', pg.evaluate("Math.abs(nameCase('person',0,260,{label:''}).p1[1]-105)<1"))
    check('no room under the name: the arrow never points backwards', pg.evaluate("[130,140,150,160,170].every(y=>nameCase('person',0,y).down)"))
    # ---- links and files cannot run code through element ids ----
    evil = '"><img src=x onerror="window.__xss=1">'
    bad = pg.evaluate("""async id=>{openDoc(newDoc('Evil'));const base={fill:'blue',stroke:'ink',sw:2,fs:'m',seed:1};
      setEls([{...base,id,type:'rect',x:0,y:0,w:120,h:60,label:'Bad',hatch:true},{...base,id:'ok_1-a',type:'rect',x:300,y:0,w:120,h:60,label:'Good'},{...base,id:'ar1',type:'arrow',points:[[120,30],[300,30]],start:id,end:'ok_1-a',label:'',ends:'end'}]);
      const c=await packDoc();openDoc(newDoc('Clean'));return c}""", evil)
    XSS = "window.__xss===1||!!document.querySelector('#world img')"
    for name, q in (('edit', ''), ('view-only', '?view=1'), ('embed', '?embed=1')):
        xp = ctx.new_page(); xp.goto(BASE + '/app/' + q + '#d=' + bad); xp.wait_for_function("typeof doc!=='undefined'&&doc&&els.length===3"); xp.wait_for_timeout(300)
        check(f'unsafe id in a share link runs nothing ({name})', not xp.evaluate(XSS))
        if not q: check('unsafe id is replaced, safe ids and arrow ends are kept', xp.evaluate("(()=>{const[a,b,r]=els;return /^[A-Za-z0-9_-]+$/.test(a.id)&&b.id==='ok_1-a'&&r.start===a.id&&r.end===b.id})()"))
        xp.close()
    xp = ctx.new_page(); xp.goto(BASE + '/app/'); xp.wait_for_function("typeof doc!=='undefined'&&doc&&STORE.ok")
    xp.evaluate("c=>fillFrom({code:c},newDoc('Short'),false)", bad); xp.wait_for_timeout(300)
    check('unsafe id in a short link runs nothing', xp.evaluate("els.length===3") and not xp.evaluate(XSS))
    xp.evaluate("""id=>{openDoc(newDoc('Raw'));setEls([{id,type:'rect',x:0,y:0,w:120,h:60,label:'Raw',hatch:true,fill:'blue',stroke:'ink',sw:2,fs:'m',seed:1}]);render()}""", evil); xp.wait_for_timeout(300)
    check('drawing escapes ids that skipped the clean-up', xp.evaluate("document.querySelector('#world g[data-id]').dataset.id===els[0].id") and not xp.evaluate(XSS))
    xp.close()
    check('no page errors', not errors)
    if errors: print('\n'.join(errors))
    b.close()

srv.shutdown()
print('\n%d failed' % len(failures) if failures else '\nall passed')
sys.exit(1 if failures else 0)
